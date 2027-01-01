import { MODULE_ID } from "../constants.mjs";
import { AccountService } from "./account-service.mjs";
import { SettingsService } from "./settings-service.mjs";
import { PointsNotificationService } from "./points-notification-service.mjs";
import { RewardDeliveryService } from "./reward-delivery-service.mjs";
import { NativeAdvancementService } from "./native-advancement-service.mjs";
import { confirmDialog, htmlEscape, isPrimaryGM, randomId } from "../utils.mjs";

/** Player requests are carried by their own User document, not an unauthenticated socket userId.
 * The Foundry server checks document update permissions before forwarding updateUser to the GM.
 * Only the elected GM commits point changes to the World ledger.
 */
export class PlayerRedemptionService {
  static REQUEST_FLAG = "redemptionRequest";
  static RESULT_FLAG = "redemptionResult";
  static CHOICES_FLAG = "redemptionChoices";
  static #inflight = new Map();
  static #gmQueue = Promise.resolve();

  static eligibleActors(user = game.user) {
    if (!user) return [];
    const configured = new Set(AccountService.configuredActors().map(actor => actor.id));
    return AccountService.trackedActors()
      .filter(actor => {
        if (AccountService.primaryUser(actor)?.id !== user.id) return false;
        if (!actor.testUserPermission?.(user, "OWNER")) return false;
        const mode = SettingsService.get().eligibilityMode;
        // A restricted Group Actor may be invisible to its members. The Player
        // can request for an already linked owned character; the GM performs
        // authoritative group membership validation before any debit.
        return configured.has(actor.id) || (mode === "group" && !user.isGM && AccountService.hasWorldAccount(actor));
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  static canRedeemActor(actor, user = game.user) {
    return Boolean(actor && this.eligibleActors(user).some(candidate => candidate.id === actor.id));
  }

  static benefits() {
    // Do not treat the virtual Settings placeholder as a redeemable benefit.
    return SettingsService.get().benefits.filter(benefit => benefit && !benefit.virtual);
  }

  /** Flag updates merge, so a finished result may still hold an older pending marker. */
  static #isPending(result) {
    return result?.pending === true && result?.ok !== true;
  }

  /** The character or benefit of a request no longer exists, so it can never be completed. */
  static #isAbandoned(request) {
    return !game.actors.get(String(request?.actorId || ""))
      || !this.benefits().some(row => row.id === request?.benefitId);
  }

  static availableGM() {
    return Array.from(game.users).some(user => user.isGM && user.active);
  }

  static async request(actorId, benefitId, { hiddenFromPlayers = false } = {}) {
    if (game.user?.isGM) throw new Error("Use the GM Manager for GM-controlled redemptions.");
    if (!this.availableGM()) throw new Error("A GM must be online to authorize a point redemption.");
    const actor = game.actors.get(actorId);
    if (!this.canRedeemActor(actor)) throw new Error("You cannot redeem points for this character.");
    const benefit = this.benefits().find(row => row.id === benefitId);
    if (!benefit) throw new Error("That reward is no longer available.");
    const current = AccountService.balance(actor);
    if (!SettingsService.get().allowNegativeBalance && current < benefit.cost) throw new Error("Insufficient points.");
    const pending = game.user.getFlag(MODULE_ID, this.REQUEST_FLAG);
    const lastResult = game.user.getFlag(MODULE_ID, this.RESULT_FLAG);
    const hasUnansweredRequest = Boolean(pending?.id && !this.#isAbandoned(pending)
      && (pending.id !== lastResult?.id || this.#isPending(lastResult)));
    if (hasUnansweredRequest && (pending.actorId !== actor.id || pending.benefitId !== benefit.id)) {
      throw new Error("Your previous redemption is still being processed. Ask the GM to check it before requesting a different benefit.");
    }
    // A retry of an unanswered request MUST keep its original ID and original
    // privacy choice. Changing the checkbox cannot turn a pending private
    // redemption into a public one (or vice versa). A new attempt marker
    // triggers updateUser without creating another ledger debit.
    // No wall-clock timestamp is used to authorize or expire redemptions.
    const request = hasUnansweredRequest
      ? { ...pending, attempt: randomId("retry") }
      : { id: randomId("player-redeem"), actorId: actor.id, benefitId: benefit.id,
          hiddenFromPlayers: hiddenFromPlayers === true, attempt: randomId("submit") };
    if (this.#inflight.has(request.id)) throw new Error("Your redemption is already being processed.");
    let timer;
    const outcome = new Promise(resolve => {
      timer = setTimeout(() => {
        this.#inflight.delete(request.id);
        resolve({ pending: true, message: "The request was submitted; ask the GM to check it if no result appears." });
      }, 25000);
      this.#inflight.set(request.id, result => { clearTimeout(timer); resolve(result); });
    });
    try {
      await game.user.setFlag(MODULE_ID, this.REQUEST_FLAG, request);
    } catch (error) {
      clearTimeout(timer);
      this.#inflight.delete(request.id);
      throw error;
    }
    return outcome;
  }

  static onUpdateUser(user, changes) {
    const flags = changes?.flags?.[MODULE_ID];
    if (!flags) return;
    const changedResult = flags[this.RESULT_FLAG];
    if (user.id === game.user.id && changedResult?.id && this.#inflight.has(changedResult.id)) {
      // updateUser provides a differential update. Unchanged result fields (notably
      // ok and message) may be absent when the same benefit is redeemed again.
      // Read the completed result from the updated User document, and correlate
      // it with the exact pending request before resolving its promise.
      const result = user.getFlag(MODULE_ID, this.RESULT_FLAG);
      if (result?.id === changedResult.id) {
        const resolve = this.#inflight.get(result.id);
        this.#inflight.delete(result.id);
        resolve({
          id: result.id,
          ok: result.ok === true,
          pending: result.pending === true,
          stage: result.stage || "",
          message: typeof result.message === "string" && result.message.trim()
            ? result.message
            : (result.ok === true ? "Benefit redeemed successfully." : "The redemption could not be confirmed."),
          balance: result.balance
        });
      }
    }
    if ((flags[this.REQUEST_FLAG] || flags[this.CHOICES_FLAG]) && isPrimaryGM()) this.#scheduleProcessing(user);
    if (user.id === game.user?.id && changedResult?.id) {
      const current = user.getFlag(MODULE_ID, this.RESULT_FLAG);
      if (current?.pending === false && current?.ok === true && !this.#inflight.has(current.id)) {
        const noticeKey = `${current.id}:completed`;
        if (this._lastNotice !== noticeKey && this._pendingNoticeId === current.id) {
          this._lastNotice = noticeKey;
          this._pendingNoticeId = "";
          ui.notifications.info(current.message || "Redemption completed.");
        }
      }
    }
  }

  static scanPending() {
    if (!isPrimaryGM()) return;
    for (const user of game.users) {
      if (user.isGM) continue;
      const request = user.getFlag(MODULE_ID, this.REQUEST_FLAG);
      const result = user.getFlag(MODULE_ID, this.RESULT_FLAG);
      const choices = user.getFlag(MODULE_ID, this.CHOICES_FLAG);
      if (request?.id && (request.id !== result?.id ||
          (this.#isPending(result) && result.stage === "choices" &&
           choices?.id === request.id && choices.completed === true))) this.#scheduleProcessing(user);
    }
  }

  static #scheduleProcessing(user) {
    this.#gmQueue = this.#gmQueue.catch(() => {}).then(() => this.#process(user));
  }

  static async #process(user) {
    if (!isPrimaryGM() || !user || user.isGM) return;
    const request = user.getFlag(MODULE_ID, this.REQUEST_FLAG);
    const previous = user.getFlag(MODULE_ID, this.RESULT_FLAG);
    if (!request?.id || (previous?.id === request.id && !this.#isPending(previous))) return;
    const resuming = previous?.id === request.id;
    if (resuming && previous.stage !== "choices") {
      // Still waiting for GM approval, unless the benefit no longer needs it.
      const configured = this.benefits().find(row => row.id === request.benefitId);
      if (!configured || RewardDeliveryService.requiresApproval(configured)) return;
    }
    if (resuming && previous.stage === "choices"
        && user.getFlag(MODULE_ID, this.CHOICES_FLAG)?.id !== request.id) return;
    // Explicit pending and stage values: setFlag merges and would keep the previous ones.
    const result = { id: request.id, ok: false, pending: false, stage: "", message: "Redemption was not approved." };
    try {
      // The GM and player can have different system clocks. Requests are
      // authorized by ownership, Primary User, benefit validity and balance,
      // never by a timestamp supplied by the player's computer.
      const actor = game.actors.get(String(request.actorId || ""));
      if (!this.canRedeemActor(actor, user)) throw new Error("Actor ownership or Primary User no longer permits this redemption.");
      const config = SettingsService.get();
      const benefit = config.benefits.find(row => row.id === request.benefitId && !row.virtual);
      if (!benefit) throw new Error("The selected benefit is no longer configured.");
      const cost = Number(benefit.cost);
      if (!Number.isSafeInteger(cost) || cost < 1) throw new Error("The selected benefit has an invalid cost.");
      const sourceId = `player-redemption:${request.id}`;
      if (!RewardDeliveryService.requiresApproval(benefit) && await RewardDeliveryService.requiresNativeChoice(benefit)) {
        const choices = user.getFlag(MODULE_ID, this.CHOICES_FLAG);
        if (!resuming || previous.stage !== "choices" || choices?.id !== request.id || choices?.completed !== true) {
          result.pending = true;
          result.stage = "choices";
          result.message = "Choose the native D&D5e Advancement options to finish your reward. No points have been deducted.";
          await user.setFlag(MODULE_ID, this.RESULT_FLAG, result);
          return;
        }
        const parts = await RewardDeliveryService.nativeSources(benefit);
        const existing = RewardDeliveryService.findDocuments(sourceId);
        const missing = parts.filter(part => !existing.some(match =>
          match.actor.id === actor.id && match.kind === "Item" && match.flag.partId === `${actor.id}:${part.index}:item`));
        if (missing.length) throw new Error("Advancement choices have not been fully applied to the Actor. Resume the redemption; no points were deducted.");
      }
      if (RewardDeliveryService.requiresApproval(benefit)) {
        // Player never receives the list, count, or IDs of the GM's available
        // recipients. An explicit GM approval is necessary before ANY debit.
        result.pending = true;
        result.message = "Your group reward is awaiting GM approval. No points have been spent yet.";
        await user.setFlag(MODULE_ID, this.RESULT_FLAG, result);
        Hooks.callAll(`${MODULE_ID}.groupRewardPending`, { requestId: request.id });
        ui.notifications.info(`${user.name} requests a group reward: ${benefit.name}. Open the GM Manager → Redeem Benefit to approve recipients.`);
        return;
      }
      const receipt = await RewardDeliveryService.redeem({ actor, benefit, sourceId,
        requestedByUserId: user.id, allowReview: resuming && previous.stage === "choices" });
      const entry = receipt.entry;
      const remaining = receipt.balance;
      if (!entry) throw new Error("The redemption transaction could not be verified.");
      const alreadyPosted = Array.from(game.messages).some(message => message.getFlag(MODULE_ID, "playerRedemption")?.transactionId === entry.id);
      if (!alreadyPosted) {
        try {
          // Only this one player's explicit choice controls this particular
          // Chat Card. Send a native whisper directly, never post publicly and
          // hide it afterwards. Include every GM explicitly (active or not).
          const whisper = request.hiddenFromPlayers === true
            ? Array.from(new Set([user.id, ...Array.from(game.users).filter(gm => gm.isGM).map(gm => gm.id)]))
            : [];
          await ChatMessage.create({
            content: this.chatCardContent({ actor, benefit, cost, remaining, redeemedBy: "Player", requestedByName: user.name }),
            ...(whisper.length ? { whisper } : {}),
            // The GM is still the author/committer. Speaker identifies the character
            // who actually redeemed, rather than the GM relaying the request.
            speaker: ChatMessage.getSpeaker({ actor, alias: actor.name }),
            style: CONST.CHAT_MESSAGE_STYLES.IC,
            flags: { [MODULE_ID]: { playerRedemption: {
              transactionId: entry.id, actorId: actor.id, accountType: entry.accountType,
              accountId: entry.accountId, cost, requestId: request.id, requestedByUserId: user.id,
              hiddenFromPlayers: request.hiddenFromPlayers === true, deliveryKey: sourceId, refunded: false
            } } }
          });
        } catch (chatError) {
          console.error(`${MODULE_ID} | Points debited but the redemption Chat Card could not be published.`, chatError);
          ui.notifications.error(`Points were debited for ${actor.name}, but the Chat Card failed. Check the ledger.`, { permanent: true });
        }
      }
      result.ok = true;
      result.message = `${actor.name} redeemed ${benefit.name} for ${cost} points.`;
      result.balance = remaining;
    } catch (error) {
      result.message = error?.message || "The GM could not process this redemption.";
      if (resuming && previous.stage === "choices") {
        // If native choices already modified the Actor, dropping the pending
        // request would allow a new ID and a second permanent grant. Keep the
        // same ID open until the GM can safely finish the ledger transaction.
        result.pending = true;
        result.stage = "choices";
        result.message = `${result.message} The redemption remains incomplete; continue when the GM resolves the problem.`;
        ui.notifications.warn(`Reward for ${user.name} needs GM attention: ${result.message}`);
      }
      console.warn(`${MODULE_ID} | Player redemption rejected: ${result.message}`);
    }
    await user.setFlag(MODULE_ID, this.RESULT_FLAG, result);
  }

  static pendingChoices(user = game.user) {
    if (!user || user.isGM) return null;
    const request = user.getFlag(MODULE_ID, this.REQUEST_FLAG);
    const result = user.getFlag(MODULE_ID, this.RESULT_FLAG);
    if (request?.id && result?.id === request.id && this.#isPending(result) && result.stage === "choices"
        && !this.#isAbandoned(request)) {
      return { request, result };
    }
    return null;
  }

  static async continueChoices() {
    const pending = this.pendingChoices();
    if (!pending) throw new Error("There is no incomplete Advancement redemption.");
    const { request } = pending;
    const actor = game.actors.get(request.actorId);
    if (!this.canRedeemActor(actor)) throw new Error("This character is no longer eligible to complete the reward.");
    const benefit = SettingsService.get().benefits.find(row => row.id === request.benefitId);
    if (!benefit) throw new Error("This reward is no longer available.");
    const sourceId = `player-redemption:${request.id}`;
    const parts = await RewardDeliveryService.nativeSources(benefit);
    // If the GM removed the native choices from this benefit, the GM can finish it directly.
    for (const part of parts) {
      const progress = await NativeAdvancementService.grant({
        actor, source: part.source, key: sourceId,
        partId: `${actor.id}:${part.index}:item`
      });
      if (!progress.completed) {
        this._pendingNoticeId = request.id;
        return { completed: false, cancelled: true };
      }
    }
    // This is an untrusted player signal. GM still checks flags on the actual
    // Actor's delivered Items and commits ledger only if all parts exist.
    this._pendingNoticeId = request.id;
    await game.user.setFlag(MODULE_ID, this.CHOICES_FLAG, {
      id: request.id, completed: true, updateId: randomId("choice-complete")
    });
    return { completed: true, awaitingGM: true };
  }

  static pendingGroupRequests() {
    if (!game.user?.isGM) return [];
    return Array.from(game.users).filter(user => !user.isGM).flatMap(user => {
      const request = user.getFlag(MODULE_ID, this.REQUEST_FLAG);
      const result = user.getFlag(MODULE_ID, this.RESULT_FLAG);
      if (!request?.id || result?.id !== request.id || !this.#isPending(result)) return [];
      const actor = game.actors.get(request.actorId);
      const benefit = SettingsService.get().benefits.find(row => row.id === request.benefitId);
      const approvable = Boolean(actor && benefit && RewardDeliveryService.requiresApproval(benefit));
      if (!approvable && result.stage === "choices" && !this.#isAbandoned(request)) return [];
      // A request whose benefit or character changed stays visible so the GM can dismiss it.
      if (!approvable) return [{ id: request.id, userId: user.id, actorName: actor?.name ?? "Deleted character",
        userName: user.name, benefitName: benefit?.name ?? "Deleted benefit", cost: 0, groupInventory: false, invalid: true }];
      return [{ id: request.id, userId: user.id, actorName: actor.name,
            userName: user.name, benefitName: benefit.name, cost: benefit.cost,
            groupInventory: benefit.delivery?.target === "group-inventory" }];
    });
  }

  static async resolveGroupRequest(userId, requestId, { recipientIds = [], reject = false } = {}) {
    if (!isPrimaryGM()) throw new Error("Only the primary GM can approve a group reward.");
    const user = game.users.get(userId);
    const request = user?.getFlag(MODULE_ID, this.REQUEST_FLAG);
    const previous = user?.getFlag(MODULE_ID, this.RESULT_FLAG);
    if (!user || request?.id !== requestId || previous?.id !== requestId || !this.#isPending(previous)) {
      throw new Error("This group reward is no longer pending.");
    }
    const result = { id: requestId, ok: false, pending: false, stage: "", message: "The GM rejected the group reward request." };
    if (reject) {
      await user.setFlag(MODULE_ID, this.RESULT_FLAG, result);
      Hooks.callAll(`${MODULE_ID}.groupRewardPending`, { requestId });
      return result;
    }
    const actor = game.actors.get(request.actorId);
    if (!this.canRedeemActor(actor, user)) throw new Error("This player is no longer authorized to redeem for that Actor.");
    const benefit = SettingsService.get().benefits.find(row => row.id === request.benefitId);
    if (!benefit || !RewardDeliveryService.requiresApproval(benefit)) throw new Error("This is not a valid group reward.");
    const recipients = [...new Set(recipientIds.map(String))];
    if (!recipients.length || recipients.some(id => !game.actors.get(id))) throw new Error("Select valid reward recipients.");
    if (benefit.delivery.target === "group-inventory" && recipients.some(id => game.actors.get(id)?.type !== "group")) {
      throw new Error("Select Group Actors for a group inventory reward.");
    }
    const receipt = await RewardDeliveryService.redeem({ actor, benefit, sourceId: `player-redemption:${request.id}`,
      recipients, requestedByUserId: user.id, nativeByGM: true });
    const entry = receipt.entry;
    const alreadyPosted = Array.from(game.messages).some(message => message.getFlag(MODULE_ID, "playerRedemption")?.transactionId === entry.id);
    if (!alreadyPosted) {
      const whisper = request.hiddenFromPlayers === true
        ? Array.from(new Set([user.id, ...Array.from(game.users).filter(gm => gm.isGM).map(gm => gm.id)])) : [];
      await ChatMessage.create({
        content: this.chatCardContent({ actor, benefit, cost: benefit.cost, remaining: receipt.balance,
          redeemedBy: "Player", requestedByName: user.name }),
        ...(whisper.length ? { whisper } : {}),
        speaker: ChatMessage.getSpeaker({ actor, alias: actor.name }),
        style: CONST.CHAT_MESSAGE_STYLES.IC,
        flags: { [MODULE_ID]: { playerRedemption: {
          transactionId: entry.id, actorId: actor.id, accountType: entry.accountType,
          accountId: entry.accountId, cost: benefit.cost, requestId: request.id,
          requestedByUserId: user.id, hiddenFromPlayers: request.hiddenFromPlayers === true,
          deliveryKey: receipt.key, refunded: false
        } } }
      });
    }
    result.ok = true;
    result.message = `${actor.name} redeemed ${benefit.name} for ${benefit.cost} Points (GM approved).`;
    result.balance = receipt.balance;
    await user.setFlag(MODULE_ID, this.RESULT_FLAG, result);
    Hooks.callAll(`${MODULE_ID}.groupRewardPending`, { requestId });
    return result;
  }

  /** Same card for player and GM redemption, either public or whispered.
   * Never include remaining balance unless the GM explicitly enables it. */
  static chatCardContent({ actor, benefit, cost, remaining, redeemedBy, requestedByName }) {
    const config = SettingsService.get();
    const showBalance = config.showRedemptionBalanceInChat === true;
    const source = redeemedBy === "GM" ? "GM" : "Player";
    const requester = String(requestedByName ?? "").trim();
    const actorName = htmlEscape(actor?.name ?? "Unknown Character");
    const benefitName = htmlEscape(benefit?.name ?? "Unknown Benefit");
    const description = htmlEscape(benefit?.description ?? "");
    const points = Number(cost);
    const balance = Number(remaining);
    const origin = `${source}${requester ? ` · ${htmlEscape(requester)}` : ""}`;
    const balanceHTML = showBalance && Number.isFinite(balance)
      ? `<div class="pr-redeem-summary-row"><span>Remaining balance</span><strong>${balance} Points</strong></div>`
        + (balance < 0 ? `<div class="pr-redeem-debt-note">Negative balance</div>` : "")
      : "";
    return `<section class="pr-chat-card pr-chat-redeem pr-redeem-chat-card">`
      + `<header><i class="fa-solid fa-gift" aria-hidden="true"></i><strong>Reward Redeemed</strong></header>`
      + `<div class="pr-redeem-chat-body">`
      + `<div class="pr-redeem-chat-field"><span class="pr-redeem-chat-label">Character</span><strong class="pr-redeem-chat-value">${actorName}</strong></div>`
      + `<div class="pr-redeem-chat-field"><span class="pr-redeem-chat-label">Benefit</span><strong class="pr-redeem-chat-benefit">${benefitName}</strong></div>`
      + `<p class="pr-redeem-chat-description">${description}</p>`
      + `</div><footer class="pr-redeem-chat-footer">`
      + `<div class="pr-redeem-summary-row"><span>Cost</span><strong>-${points} Points</strong></div>`
      + balanceHTML
      + `<div class="pr-redeem-summary-row pr-redeem-origin"><span>Redeemed by</span><strong>${origin}</strong></div>`
      + `</footer><div class="pr-chat-refund-slot"></div></section>`;
  }

  static decorateChat(message, html) {
    const flag = message.getFlag(MODULE_ID, "playerRedemption");
    if (!flag) return;
    const root = html instanceof HTMLElement ? html : html?.[0];
    const slot = root?.querySelector(".pr-chat-refund-slot");
    if (!slot) return;
    slot.replaceChildren();
    if (!game.user?.isGM) return;
    const actor = game.actors.get(flag.actorId);
    const ledger = actor ? AccountService.ledger(actor, flag.accountType) : [];
    const refunded = Boolean(flag.refunded || ledger.some(entry => entry.sourceId === `reversal:${flag.transactionId}`));
    const button = document.createElement("button");
    button.type = "button";
    button.className = "pr-refund-action";
    button.disabled = refunded;
    button.innerHTML = refunded ? '<i class="fa-solid fa-check"></i> Refunded' : `<i class="fa-solid fa-rotate-left"></i> Refund ${Number(flag.cost)} Points`;
    if (!refunded) button.addEventListener("click", () => void this.refund(message, button));
    slot.append(button);
  }

  static async refund(message, button = null) {
    if (!game.user?.isGM) throw new Error("Only a GM can refund a redemption.");
    const flag = message?.getFlag(MODULE_ID, "playerRedemption");
    if (!flag?.transactionId || !flag?.actorId) throw new Error("This Chat Card has no valid redemption transaction.");
    if (button) button.disabled = true;
    try {
      const actor = game.actors.get(flag.actorId);
      if (!actor) throw new Error("The Actor was deleted. Recover/relink the account before refunding.");
      const method = SettingsService.get().pointMethod;
      if (method !== flag.accountType) throw new Error("Point Method changed since redemption. Review the archived ledger before refunding.");
      const account = AccountService.accountForActor(actor, method);
      const entry = account.ledger.find(row => row.id === flag.transactionId && row.type === "redemption" && row.actorId === actor.id);
      if (!entry || entry.accountId !== flag.accountId || entry.delta !== -flag.cost) {
        throw new Error("The original debit no longer matches this account. No points were changed.");
      }
      if (account.ledger.some(row => row.sourceId === `reversal:${entry.id}`)) {
        if (!flag.refunded) await message.setFlag(MODULE_ID, "playerRedemption", { ...flag, refunded: true });
        return;
      }
      const delivered = RewardDeliveryService.findDocuments(flag.deliveryKey || entry.sourceId);
      const accepted = await confirmDialog({
        title: "Refund Reward Redemption",
        content: `<p>Refund <strong>${flag.cost} Points</strong> to <strong>${htmlEscape(actor.name)}</strong> for <strong>${htmlEscape(entry.title)}</strong>?</p><p>The original redemption remains in the ledger, linked to a reversal.</p>${delivered.length ? `<p><strong>${delivered.length} delivered document(s)</strong> will be checked for removal. Modified or moved rewards need GM review.</p>` : ""}`,
        yes: "Refund Points"
      });
      if (!accepted) return;
      // Revalidate immediately before commit; sourceId makes repeat refunds idempotent.
      const latest = AccountService.accountForActor(actor, method);
      if (latest.ledger.some(row => row.sourceId === `reversal:${entry.id}`)) return;
      const reversal = await AccountService.reverse(actor, entry, method);
      if (flag.deliveryKey) {
        const cleanup = await RewardDeliveryService.refundDelivery(flag.deliveryKey).catch(error => ({ issues: [error.message] }));
        if (cleanup.issues?.length) ui.notifications.warn(`Points refunded, but some delivered rewards need GM review: ${cleanup.issues.join("; ")}`, { permanent: true });
      }
      // Reversal is already committed at this point; private Chat feedback is
      // best-effort and does not affect the refund or its idempotent source ID.
      await PointsNotificationService.notifyCommit(actor, reversal, {
        kind: "refund", title: entry.title, description: entry.description,
        // A hidden redemption must not be revealed to a different Player if
        // Primary User ownership has changed since the original request.
        ...(flag.hiddenFromPlayers === true ? { whisperToUserId: String(flag.requestedByUserId ?? "") } : {})
      });
      await message.setFlag(MODULE_ID, "playerRedemption", { ...flag, refunded: true });
      ui.notifications.info(`${flag.cost} points refunded to ${actor.name}.`);
    } catch (error) {
      ui.notifications.error(error.message, { permanent: true });
      console.error(`${MODULE_ID} | Player redemption refund failed`, error);
    } finally {
      if (button) {
        const updated = message.getFlag(MODULE_ID, "playerRedemption");
        const refunded = updated?.refunded === true;
        button.disabled = refunded;
        if (refunded) button.innerHTML = '<i class="fa-solid fa-check"></i> Refunded';
      }
    }
  }
}
