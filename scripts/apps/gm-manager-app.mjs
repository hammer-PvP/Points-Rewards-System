import { MODULE_ID, POINT_METHODS } from "../constants.mjs";
import { AccountService } from "../services/account-service.mjs";
import { SettingsService } from "../services/settings-service.mjs";
import { VotingService } from "../services/voting-service.mjs";
import { PlayerRedemptionService } from "../services/player-redemption-service.mjs";
import { RewardDeliveryService } from "../services/reward-delivery-service.mjs";
import { PointsNotificationService } from "../services/points-notification-service.mjs";
import { TieBreakApp } from "./tie-break-app.mjs";
import { confirmDialog, htmlEscape, randomId } from "../utils.mjs";

const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

export class GMManagerApp extends HandlebarsApplicationMixin(ApplicationV2) {
  static current = null;

  constructor(options = {}) {
    super(options);
    this.activeTab = String(options.activeTab ?? "voting");
    this.selectedProfileId = String(options.selectedProfileId ?? "");
    this._busy = false;
  }

  static DEFAULT_OPTIONS = {
    id: "points-rewards-manager",
    classes: ["points-rewards-system", "pr-manager-app", "standard-form"],
    tag: "form",
    position: { width: 760, height: 700 },
    window: { title: "Polls, Points & Rewards", resizable: true }
  };

  static PARTS = {
    main: { template: `modules/${MODULE_ID}/templates/manager.hbs` }
  };

  async _prepareContext() {
    if (!game.user.isGM) throw new Error("Only a GM can use Polls, Points & Rewards Manager.");
    const config = SettingsService.get();
    await AccountService.ensureConfiguredPrimaryUsers(config);
    const actors = AccountService.configuredActors(config);
    const accountRows = AccountService.accountRows(config);
    const reasons = SettingsService.reasons(config);
    const benefits = SettingsService.benefits(config);
    const activeVote = VotingService.active();
    const votingProfiles = SettingsService.votingProfiles(config);
    if (!this.selectedProfileId || !votingProfiles.some(profile => profile.id === this.selectedProfileId)) this.selectedProfileId = votingProfiles[0]?.id ?? "";
    const transfer = AccountService.transferOptions(config.pointMethod);
    const submittedIds = new Set(Object.keys(activeVote?.ballots ?? {}));
    const eligibleUsers = (activeVote?.eligibleUserIds ?? []).map(id => game.users.get(id)).filter(Boolean);
    const ballotDetails = activeVote ? VotingService.ballotDetails(activeVote) : [];

    return {
      config,
      activeTab: this.activeTab,
      hasFolder: actors.length > 0,
      folderName: config.eligibilityMode === "manual" ? "Manual Selection" : config.eligibilityMode === "group" ? (game.actors.get(config.eligibilityGroupActorId)?.name ?? "Group not selected") : (game.folders.get(config.actorFolderId)?.name ?? "No folder selected"),
      actors: actors.map(actor => ({
        id: actor.id,
        name: actor.name,
        img: actor.img ?? "icons/svg/mystery-man.svg",
        balance: AccountService.balance(actor),
        ownerName: AccountService.primaryUser(actor)?.name ?? "No Primary User"
      })),
      redeemActors: actors
        .filter(actor => config.pointMethod !== POINT_METHODS.ACCOUNT || AccountService.primaryUser(actor))
        .map(actor => ({
          id: actor.id,
          name: actor.name,
          img: actor.img ?? "icons/svg/mystery-man.svg",
          balance: AccountService.balance(actor),
          ownerName: AccountService.primaryUser(actor)?.name ?? "No Primary User"
        })),
      accountRows: accountRows.map(row => ({
        ...row,
        secondary: row.type === "user" ? row.actorNames.join(", ") : "Character account"
      })),
      reasons,
      benefits,
      pendingGroupRewards: PlayerRedemptionService.pendingGroupRequests(),
      deliveryHistory: RewardDeliveryService.listHistory().slice(0, 15).map(item => ({ ...item,
        status: item.status ?? "unknown", expiresLabel: item.expiresAt === null ? "Permanent" : `World time ${item.expiresAt}`
      })),
      votingProfiles: votingProfiles.map(profile => ({
        ...profile,
        selected: profile.id === this.selectedProfileId,
        questionCount: profile.questions.length,
        publicBallots: profile.ballotVisibility === "public"
      })),
      selectedVotingProfile: (() => {
        const profile = votingProfiles.find(profile => profile.id === this.selectedProfileId);
        return profile ? { ...profile, questions: profile.questions.map((question, index) => ({ ...question, position: index + 1 })) } : null;
      })(),
      activeVote: activeVote ? {
        ...activeVote,
        submitted: submittedIds.size,
        total: activeVote.eligibleUserIds.length,
        pendingNames: eligibleUsers.filter(user => !submittedIds.has(user.id)).map(user => user.name).join(", ") || "None",
        ballotDetails,
        visibilityLabel: activeVote.ballotVisibility === "public" ? "Public" : "Secret",
        questionCount: activeVote.questions?.length ?? 0
      } : null,
      accountWide: config.pointMethod === POINT_METHODS.ACCOUNT,
      allowNegativeBalance: config.allowNegativeBalance,
      transferSources: transfer.sources.map(row => ({
        ...row,
        statusLabel: row.orphan ? "ORPHANED" : "Active",
        secondary: `${row.ownerName} · ${row.balance} pts${row.oldId ? ` · ID ${row.oldId}` : ""}`
      })),
      transferDestinations: transfer.destinations.map(row => ({
        ...row,
        statusLabel: row.orphan ? "ORPHANED" : "Active",
        secondary: `${row.ownerName} · ${row.balance} pts${row.oldId ? ` · ID ${row.oldId}` : ""}`
      }))
    };
  }

  _onRender() {
    GMManagerApp.current = this;
    const root = this.element;
    root.querySelectorAll("[data-manager-tab]").forEach(button => button.addEventListener("click", event => {
      event.preventDefault();
      this.#setTab(button.dataset.managerTab);
    }));

    root.querySelector('[name="votingProfile"]')?.addEventListener("change", event => { this.selectedProfileId = String(event.currentTarget.value ?? ""); });
    root.querySelector('[data-action="start-vote"]')?.addEventListener("click", event => void this.#startVote(event));
    root.querySelector('[data-action="finish-vote"]')?.addEventListener("click", event => void this.#finishVote(event));
    root.querySelector('[data-action="cancel-vote"]')?.addEventListener("click", event => void this.#cancelVote(event));
    root.querySelector('[data-action="remind-vote"]')?.addEventListener("click", event => {
      event.preventDefault();
      void VotingService.remindPending();
    });

    root.querySelector('[data-action="select-all-recipients"]')?.addEventListener("click", event => {
      event.preventDefault();
      root.querySelectorAll('input[name="recipient"]:not(:disabled)').forEach(input => { input.checked = true; });
      this.#refreshRecipientLabel();
    });
    root.querySelector('[data-action="clear-recipients"]')?.addEventListener("click", event => {
      event.preventDefault();
      root.querySelectorAll('input[name="recipient"]').forEach(input => { input.checked = false; });
      this.#refreshRecipientLabel();
    });
    root.querySelectorAll('input[name="recipient"]').forEach(input => input.addEventListener("change", () => this.#refreshRecipientLabel()));
    root.querySelector('[name="giveReason"]')?.addEventListener("change", () => this.#refreshGiveReason());
    root.querySelector('[name="customPoints"]')?.addEventListener("input", () => this.#refreshGiveReason());
    root.querySelector('[data-action="give-points"]')?.addEventListener("click", event => void this.#givePoints(event));

    root.querySelector('[name="redeemActor"]')?.addEventListener("change", () => this.#refreshRedeem());
    root.querySelector('[name="redeemBenefit"]')?.addEventListener("change", () => this.#refreshRedeemPreview());
    root.querySelector('[data-action="redeem-benefit"]')?.addEventListener("click", event => void this.#redeem(event));
    root.querySelectorAll('[data-action="approve-group-reward"]').forEach(button => button.addEventListener("click", event => void this.#reviewGroupReward(event, button, false)));
    root.querySelectorAll('[data-action="reject-group-reward"]').forEach(button => button.addEventListener("click", event => void this.#reviewGroupReward(event, button, true)));

    root.querySelector('[name="transferSource"]')?.addEventListener("change", () => this.#refreshTransferPreview());
    root.querySelector('[name="transferDestination"]')?.addEventListener("change", () => this.#refreshTransferPreview());
    root.querySelector('[data-action="transfer-points"]')?.addEventListener("click", event => void this.#transferPoints(event));

    this.#setTab(this.activeTab, { focus: false });
    this.#refreshRecipientLabel();
    this.#refreshGiveReason();
    this.#refreshRedeem();
    this.#refreshTransferPreview();
  }

  async close(options = {}) {
    if (GMManagerApp.current === this) GMManagerApp.current = null;
    return super.close(options);
  }

  #setTab(tab, { focus = true } = {}) {
    const allowed = new Set(["voting", "give", "redeem", "transfer"]);
    this.activeTab = allowed.has(tab) ? tab : "voting";
    for (const button of this.element.querySelectorAll("[data-manager-tab]")) {
      const active = button.dataset.managerTab === this.activeTab;
      button.classList.toggle("active", active);
      button.setAttribute("aria-selected", active ? "true" : "false");
    }
    for (const panel of this.element.querySelectorAll("[data-manager-panel]")) {
      panel.hidden = panel.dataset.managerPanel !== this.activeTab;
    }
    if (focus) this.element.querySelector(`[data-manager-panel="${this.activeTab}"] input, [data-manager-panel="${this.activeTab}"] select, [data-manager-panel="${this.activeTab}"] button`)?.focus?.();
  }

  #refreshRecipientLabel() {
    const selected = Array.from(this.element.querySelectorAll('input[name="recipient"]:checked'));
    const label = this.element.querySelector("[data-recipient-label]");
    if (label) label.textContent = selected.length ? `${selected.length} selected` : "Select recipients...";
  }

  #refreshGiveReason() {
    const select = this.element.querySelector('[name="giveReason"]');
    const custom = this.element.querySelector("[data-custom-reason]");
    const preview = this.element.querySelector("[data-give-preview]");
    if (!select) return;
    const option = select.selectedOptions?.[0];
    const isCustom = select.value === "__custom__";
    if (custom) custom.hidden = !isCustom;
    if (preview) {
      if (isCustom) {
        const raw = String(this.element.querySelector('[name="customPoints"]')?.value ?? "").trim();
        const amount = Number(raw);
        const valid = raw !== "" && Number.isSafeInteger(amount) && amount !== 0;
        preview.textContent = valid ? `${amount > 0 ? "+" : ""}${amount} each` : "Enter non-zero whole points";
        preview.classList.toggle("negative", valid && amount < 0);
      } else {
        preview.textContent = `+${Math.max(1, Math.trunc(Number(option?.dataset.points) || 1))} each`;
        preview.classList.remove("negative");
      }
    }
  }

  async #startVote(event) {
    event.preventDefault();
    if (this._busy) return;
    try {
      this._busy = true;
      const profileId = String(this.element.querySelector('[name="votingProfile"]')?.value ?? this.selectedProfileId);
      this.selectedProfileId = profileId;
      await VotingService.start(profileId);
      ui.notifications.info("Poll opened.");
      this.activeTab = "voting";
      await this.render({ force: true });
    } catch (error) {
      console.error(`${MODULE_ID} | Could not start voting.`, error);
      ui.notifications.error(error.message);
    } finally {
      this._busy = false;
    }
  }

  async #finishVote(event) {
    event.preventDefault();
    if (this._busy) return;
    try {
      this._busy = true;
      const close = await VotingService.requestClose();
      if (!close) return;
      if (close.ties.length) {
        new TieBreakApp(close.results).render({ force: true });
      } else {
        await VotingService.finalize({});
        ui.notifications.info("Poll finalized.");
      }
      this.activeTab = "voting";
      await this.render({ force: true });
    } catch (error) {
      console.error(`${MODULE_ID} | Could not finish poll.`, error);
      ui.notifications.error(error.message, { permanent: true });
    } finally {
      this._busy = false;
    }
  }

  async #cancelVote(event) {
    event.preventDefault();
    if (this._busy) return;
    try {
      this._busy = true;
      const cancelled = await VotingService.cancel();
      if (cancelled) {
        ui.notifications.info("Poll cancelled. No points were awarded.");
        this.activeTab = "voting";
        await this.render({ force: true });
      }
    } catch (error) {
      console.error(`${MODULE_ID} | Could not cancel poll.`, error);
      ui.notifications.error(error.message, { permanent: true });
    } finally {
      this._busy = false;
    }
  }

  async #givePoints(event) {
    event.preventDefault();
    if (this._busy) return;
    const recipientIds = Array.from(this.element.querySelectorAll('input[name="recipient"]:checked')).map(input => input.value);
    if (!recipientIds.length) return ui.notifications.warn("Select at least one recipient.");
    const config = SettingsService.get();
    const reasonSelect = this.element.querySelector('[name="giveReason"]');
    const option = reasonSelect?.selectedOptions?.[0];
    let title = "";
    let description = "";
    let points = 0;
    if (reasonSelect?.value === "__custom__") {
      title = String(this.element.querySelector('[name="customReason"]')?.value ?? "").trim();
      description = String(this.element.querySelector('[name="customDescription"]')?.value ?? "").trim();
      const raw = String(this.element.querySelector('[name="customPoints"]')?.value ?? "").trim();
      points = Number(raw);
      if (!title) return ui.notifications.warn("Enter a reason for the custom award.");
      if (!raw || !Number.isSafeInteger(points) || points === 0) return ui.notifications.warn("Custom points must be a non-zero whole number (e.g. +5 or -5).");
    } else {
      title = String(option?.dataset.title ?? option?.textContent ?? "Point Award").trim();
      description = String(option?.dataset.description ?? "");
      points = Math.max(1, Math.trunc(Number(option?.dataset.points) || 1));
    }

    const rows = AccountService.accountRows(config).filter(row => recipientIds.includes(row.id));
    if (!rows.length) return ui.notifications.warn("No valid recipients were selected.");
    if (points < 0 && !config.allowNegativeBalance) {
      const insufficient = rows.filter(row => row.balance + points < 0);
      if (insufficient.length) return ui.notifications.warn(`Insufficient points for: ${insufficient.map(row => row.name).join(", ")}. Negative balances are disabled.`);
    }
    const names = rows.map(row => `<li>${htmlEscape(row.name)}</li>`).join("");
    const signedPoints = `${points > 0 ? "+" : ""}${points}`;
    const accepted = await confirmDialog({
      title: points < 0 ? "Confirm Point Adjustment" : "Confirm Point Award",
      content: `<p><strong>${htmlEscape(title)}</strong> — ${signedPoints} points each</p><p>Recipients: ${rows.length}</p><ul>${names}</ul>`,
      yes: `Confirm ${signedPoints} Each`,
      danger: points < 0
    });
    if (!accepted) return;

    const batchId = randomId("batch");
    try {
      this._busy = true;
      // Validate the balances again after confirmation, before committing any row.
      if (points < 0 && !SettingsService.get().allowNegativeBalance) {
        const currentRows = AccountService.accountRows(SettingsService.get()).filter(row => recipientIds.includes(row.id));
        if (currentRows.length !== rows.length || currentRows.some(row => row.balance + points < 0)) {
          throw new Error("A recipient's balance or eligibility changed. Reopen Give Points and review the adjustment.");
        }
      }
      for (const row of rows) {
        const actor = AccountService.resolveRowActor(row);
        if (!actor) continue;
        const result = await AccountService.commit(actor, {
          delta: points,
          type: points < 0 ? "adjustment" : "award",
          title,
          description,
          batchId,
          sourceId: `award:${batchId}:${row.id}`
        });
        // Chat is best-effort; a failed notification must not halt a batch
        // after the ledger successfully credited/debited its recipient.
        await PointsNotificationService.notifyCommit(actor, result);
      }
      ui.notifications.info(`${Math.abs(points)} point(s) ${points < 0 ? "removed from" : "awarded to"} ${rows.length} recipient(s).`);
      this.activeTab = "give";
      await this.render({ force: true });
    } catch (error) {
      console.error(`${MODULE_ID} | Batch award failed.`, error);
      ui.notifications.error(error.message, { permanent: true });
    } finally {
      this._busy = false;
    }
  }

  #refreshRedeem() {
    const actorSelect = this.element.querySelector('[name="redeemActor"]');
    const balanceNode = this.element.querySelector("[data-redeem-balance]");
    const benefitSelect = this.element.querySelector('[name="redeemBenefit"]');
    if (!actorSelect || !benefitSelect) return;
    const actor = game.actors.get(actorSelect.value);
    const balance = actor ? AccountService.balance(actor) : 0;
    if (balanceNode) balanceNode.textContent = String(balance);
    const allowDebt = SettingsService.get().allowNegativeBalance;
    let available = 0;
    for (const option of benefitSelect.querySelectorAll("option[data-cost]")) {
      const cost = Math.max(1, Math.trunc(Number(option.dataset.cost) || 1));
      const allowed = allowDebt || cost <= balance;
      option.disabled = !allowed;
      option.hidden = !allowed;
      if (allowed) available += 1;
    }
    if (benefitSelect.selectedOptions?.[0]?.disabled) {
      const next = Array.from(benefitSelect.options).find(option => option.dataset.cost && !option.disabled);
      benefitSelect.value = next?.value ?? "";
    }
    const empty = this.element.querySelector("[data-no-affordable-benefits]");
    if (empty) empty.hidden = available > 0;
    this.#refreshRedeemPreview();
  }

  #refreshRedeemPreview() {
    const actorSelect = this.element.querySelector('[name="redeemActor"]');
    const benefitSelect = this.element.querySelector('[name="redeemBenefit"]');
    const preview = this.element.querySelector("[data-redeem-preview]");
    const effect = this.element.querySelector("[data-benefit-effect]");
    const effectName = this.element.querySelector("[data-benefit-effect-name]");
    const effectDescription = this.element.querySelector("[data-benefit-effect-description]");
    const button = this.element.querySelector('[data-action="redeem-benefit"]');
    if (!actorSelect || !benefitSelect || !preview || !button) return;
    const actor = game.actors.get(actorSelect.value);
    const option = benefitSelect.selectedOptions?.[0];
    if (!actor || !option?.dataset.cost || option.disabled) {
      preview.textContent = "Select an available benefit.";
      preview.classList.remove("debt");
      if (effect) effect.hidden = true;
      button.disabled = true;
      return;
    }
    if (effect) effect.hidden = false;
    if (effectName) effectName.textContent = String(option.dataset.name ?? option.textContent ?? "Benefit").trim();
    if (effectDescription) effectDescription.textContent = String(option.dataset.description ?? "").trim() || "No description configured.";
    const balance = AccountService.balance(actor);
    const cost = Math.max(1, Math.trunc(Number(option.dataset.cost) || 1));
    const after = balance - cost;
    preview.textContent = after < 0
      ? `After redemption: ${after} points — debt of ${Math.abs(after)} points.`
      : `After redemption: ${after} points.`;
    preview.classList.toggle("debt", after < 0);
    button.disabled = false;
  }

  async #chooseRecipients(benefit) {
    const delivery = RewardDeliveryService.normalize(benefit.delivery);
    const candidates = delivery.target === "group-inventory"
      ? RewardDeliveryService.groupActors() : Array.from(game.actors);
    const eligibleIds = new Set(AccountService.configuredActors().map(actor => actor.id));
    if (!candidates.length) { ui.notifications.warn("No valid recipient Actors are available."); return null; }
    // Use a core modal rather than custom overlays; no candidates are sent to players.
    const content = `<p>GM only: select the Actors receiving <strong>${htmlEscape(benefit.name)}</strong>.</p>
      <div class="pr-gm-recipients">${candidates.sort((a,b)=>a.name.localeCompare(b.name)).map(actor =>
        `<label><input type="checkbox" name="rewardRecipient" value="${htmlEscape(actor.id)}" ${delivery.target === "group" && eligibleIds.has(actor.id) ? "checked" : ""}> ${htmlEscape(actor.name)} <small>(${htmlEscape(actor.type)})</small></label>`).join("")}</div>`;
    const DialogV2 = foundry.applications.api.DialogV2;
    if (!DialogV2?.wait) throw new Error("GM recipient approval requires Foundry DialogV2.");
    return DialogV2.wait({ window: { title: "Approve Reward Recipients" }, content, buttons: [
      { action: "cancel", label: "Cancel", callback: () => null },
      { action: "approve", label: "Use Selected", default: true, callback: (_event, button) => {
        const checked = Array.from(button.form?.querySelectorAll('[name="rewardRecipient"]:checked') ?? []);
        return checked.map(input => input.value);
      } }
    ] });
  }

  async #reviewGroupReward(event, button, reject) {
    event.preventDefault();
    if (this._busy) return;
    const userId = button.dataset.userId;
    const requestId = button.dataset.requestId;
    const info = PlayerRedemptionService.pendingGroupRequests().find(row => row.userId === userId && row.id === requestId);
    if (!info) return ui.notifications.warn("This request is no longer pending.");
    const user = game.users.get(userId);
    const request = user.getFlag(MODULE_ID, PlayerRedemptionService.REQUEST_FLAG);
    const benefit = SettingsService.get().benefits.find(row => row.id === request.benefitId);
    if (!benefit && !reject) return ui.notifications.error("Benefit no longer exists.");
    let recipientIds = [];
    if (reject) {
      const confirmed = await confirmDialog({ title: "Reject Group Reward?", content: `<p>Reject ${htmlEscape(info.benefitName)} requested by ${htmlEscape(info.actorName)}? No points will be deducted.</p>`, yes: "Reject" });
      if (!confirmed) return;
    } else {
      const selection = await this.#chooseRecipients(benefit);
      if (!selection) return;
      recipientIds = selection;
      if (!recipientIds.length) return ui.notifications.warn("Select at least one recipient.");
    }
    try {
      this._busy = true;
      const result = await PlayerRedemptionService.resolveGroupRequest(userId, requestId, { recipientIds, reject });
      ui.notifications.info(result.message);
      await this.render({ force: true });
    } catch (error) { ui.notifications.error(error.message, { permanent: true }); }
    finally { this._busy = false; }
  }

  async #redeem(event) {
    event.preventDefault();
    if (this._busy) return;
    const actor = game.actors.get(this.element.querySelector('[name="redeemActor"]')?.value);
    const select = this.element.querySelector('[name="redeemBenefit"]');
    const option = select?.selectedOptions?.[0];
    if (!actor || !option?.dataset.cost || option.disabled) return ui.notifications.warn("Select an Actor and an available benefit.");
    const currentBenefit = SettingsService.get().benefits.find(row => row.id === option.value);
    if (!currentBenefit) return ui.notifications.warn("This benefit no longer exists. Reopen the Manager.");
    const cost = Number(currentBenefit.cost);
    const name = currentBenefit.name;
    const description = currentBenefit.description;
    const before = AccountService.balance(actor);
    const after = before - cost;
    const allowDebt = SettingsService.get().allowNegativeBalance;
    if (after < 0 && !allowDebt) return ui.notifications.warn("This Actor does not have enough points for that benefit.");

    const warning = after < 0
      ? `<p class="pr-debt-warning"><strong>Warning:</strong> this redemption will put ${htmlEscape(actor.name)} at <strong>${after} points</strong> (${Math.abs(after)} points of debt).</p>`
      : "";
    const accepted = await confirmDialog({
      title: "Confirm Benefit Redemption",
      content: `<p><strong>${htmlEscape(actor.name)}</strong> will redeem <strong>${htmlEscape(name)}</strong> for ${cost} points.</p><p>${htmlEscape(description)}</p><p>Balance: ${before} → <strong>${after}</strong></p>${warning}`,
      yes: after < 0 ? `Redeem → ${after}` : "Redeem Benefit",
      danger: after < 0
    });
    if (!accepted) return;

    try {
      this._busy = true;
      const benefit = SettingsService.get().benefits.find(row => row.id === option.value);
      if (!benefit || benefit.cost !== cost || benefit.description !== description) {
        throw new Error("Benefit settings changed during confirmation. Reopen the Manager to review the updated reward.");
      }
      const recipientIds = RewardDeliveryService.requiresApproval(benefit) ? await this.#chooseRecipients(benefit) : null;
      if (RewardDeliveryService.requiresApproval(benefit) && !recipientIds) return;
      const result = await RewardDeliveryService.redeem({ actor, benefit, sourceId: `redeem:${randomId("benefit")}`,
        recipients: recipientIds });
      const remaining = result.balance;
      await ChatMessage.create({
        content: PlayerRedemptionService.chatCardContent({
          actor, benefit: { name, description }, cost, remaining,
          redeemedBy: "GM", requestedByName: game.user.name
        }),
        speaker: ChatMessage.getSpeaker({ actor, alias: actor.name }),
        style: CONST.CHAT_MESSAGE_STYLES.IC,
        flags: { [MODULE_ID]: { playerRedemption: {
          transactionId: result.entry.id, actorId: actor.id, accountType: result.entry.accountType,
          accountId: result.entry.accountId, cost, requestId: result.key,
          requestedByUserId: "", hiddenFromPlayers: false,
          deliveryKey: result.key, refunded: false
        } } }
      });
      ui.notifications.info(`${actor.name} redeemed ${name} for ${cost} points.`);
      this.activeTab = "redeem";
      await this.render({ force: true });
    } catch (error) {
      console.error(`${MODULE_ID} | Benefit redemption failed.`, error);
      ui.notifications.error(error.message, { permanent: true });
    } finally {
      this._busy = false;
    }
  }

  #refreshTransferPreview() {
    const sourceSelect = this.element.querySelector('[name="transferSource"]');
    const destinationSelect = this.element.querySelector('[name="transferDestination"]');
    const preview = this.element.querySelector('[data-transfer-preview]');
    const button = this.element.querySelector('[data-action="transfer-points"]');
    const sourceDetail = this.element.querySelector('[data-transfer-source-detail]');
    const destinationDetail = this.element.querySelector('[data-transfer-destination-detail]');
    if (!sourceSelect || !destinationSelect || !preview || !button) return;
    const source = sourceSelect.selectedOptions?.[0];
    const destination = destinationSelect.selectedOptions?.[0];
    if (sourceDetail && source) sourceDetail.textContent = source.dataset.secondary || "Source account";
    if (destinationDetail && destination) destinationDetail.textContent = destination.dataset.secondary || "Destination account";
    if (!source?.value || !destination?.value || source.value === destination.value) {
      preview.textContent = source?.value === destination?.value && source?.value ? "Choose a different destination account." : "Select a source and destination account.";
      preview.classList.remove("debt");
      button.disabled = true;
      return;
    }
    const amount = Math.trunc(Number(source.dataset.balance) || 0);
    const destinationBalance = Math.trunc(Number(destination.dataset.balance) || 0);
    const after = destinationBalance + amount;
    const sourceName = source.dataset.name || source.textContent || "Source";
    const destinationName = destination.dataset.name || destination.textContent || "Destination";
    preview.textContent = `${sourceName}: ${amount} → 0 · ${destinationName}: ${destinationBalance} → ${after}`;
    preview.classList.toggle("debt", after < 0 || amount < 0);
    button.disabled = amount === 0;
  }

  async #transferPoints(event) {
    event.preventDefault();
    if (this._busy) return;
    const sourceSelect = this.element.querySelector('[name="transferSource"]');
    const destinationSelect = this.element.querySelector('[name="transferDestination"]');
    const source = sourceSelect?.selectedOptions?.[0];
    const destination = destinationSelect?.selectedOptions?.[0];
    if (!source?.value || !destination?.value || source.value === destination.value) return ui.notifications.warn("Choose two different point accounts.");
    const amount = Math.trunc(Number(source.dataset.balance) || 0);
    if (!amount) return ui.notifications.warn("The source account has no balance to transfer.");
    const sourceName = String(source.dataset.name || source.textContent || "Source").trim();
    const destinationName = String(destination.dataset.name || destination.textContent || "Destination").trim();
    const destinationBalance = Math.trunc(Number(destination.dataset.balance) || 0);
    const after = destinationBalance + amount;
    const orphanNotice = source.dataset.orphan === "true" ? `<p><strong>Orphan cleanup:</strong> after a successful full-balance transfer, this orphaned source will be removed from active World data while a minimal audit tombstone is retained.</p>` : "";
    const accepted = await confirmDialog({
      title: "Transfer Full Point Balance?",
      content: `<p>This administrative recovery tool transfers the <strong>entire balance</strong>.</p><p><strong>${htmlEscape(sourceName)}</strong>: ${amount} → 0</p><p><strong>${htmlEscape(destinationName)}</strong>: ${destinationBalance} → <strong>${after}</strong></p>${orphanNotice}<p>The transfer is recorded on both ledgers with one Transfer ID.</p>`,
      yes: `Transfer ${amount} Point${Math.abs(amount) === 1 ? "" : "s"}`,
      danger: source.dataset.orphan !== "true" || amount < 0
    });
    if (!accepted) return;
    try {
      this._busy = true;
      const result = await AccountService.transferAll(source.value, destination.value, SettingsService.get().pointMethod);
      ui.notifications.info(`${result.amount} point(s) transferred from ${result.sourceName} to ${result.destinationName}.`);
      this.activeTab = "transfer";
      await this.render({ force: true });
    } catch (error) {
      console.error(`${MODULE_ID} | Point transfer failed.`, error);
      ui.notifications.error(error.message, { permanent: true });
    } finally {
      this._busy = false;
    }
  }
}
