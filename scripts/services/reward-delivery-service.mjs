import { MODULE_ID } from "../constants.mjs";
import { AccountService } from "./account-service.mjs";
import { SettingsService } from "./settings-service.mjs";
import { randomId } from "../utils.mjs";
import { RewardSourceAnalyzer } from "./reward-source-analyzer.mjs";
import { NativeAdvancementService } from "./native-advancement-service.mjs";

/**
 * Safe, optional delivery of copies of Foundry Items and Active Effects.
 * Runs only on the active GM. It never uses user-supplied document data or
 * recipient lists: templates and recipients are resolved again by the GM.
 */
export class RewardDeliveryService {
  static #queue = Promise.resolve();
  static #sweeping = false;
  static DEFAULT = Object.freeze({ target: "self", duration: "permanent", seconds: 0, documents: [] });

  static normalize(raw) {
    const source = raw && typeof raw === "object" ? raw : {};
    const target = ["self", "group", "group-inventory"].includes(source.target) ? source.target : "self";
    const duration = source.duration === "temporary" ? "temporary" : "permanent";
    const seconds = duration === "temporary" ? Math.trunc(Number(source.seconds) || 0) : 0;
    const documents = (Array.isArray(source.documents) ? source.documents : []).slice(0, 12).map(row => {
      const kind = row?.kind === "ActiveEffect" ? "ActiveEffect" : "Item";
      const actions = RewardSourceAnalyzer.normalizeActions({ ...row, kind });
      return {
        uuid: String(row?.uuid ?? "").trim().slice(0, 260), kind,
        name: String(row?.name ?? "").trim().slice(0, 100),
        itemType: String(row?.itemType ?? "").slice(0, 45),
        hasAdvancements: row?.hasAdvancements === true,
        grant: actions.grant, applyEffect: actions.applyEffect,
        effectUuid: actions.effectUuid.slice(0, 260)
      };
    }).filter(row => row.uuid && row.name);
    return { target, duration, seconds, documents };
  }

  static validate(delivery) {
    const d = this.normalize(delivery);
    if (!d.documents.length) return d;
    if (d.duration === "temporary" && (!Number.isSafeInteger(d.seconds) || d.seconds < 1 || d.seconds > 10 * 365 * 86400)) {
      throw new Error("Temporary rewards need a valid duration of 1 second to 10 in-game years.");
    }
    if (d.documents.some(row => !row.grant && !row.applyEffect)) throw new Error("Choose Grant Item/Spell or Apply Effect for every reward source.");
    if (d.duration === "temporary" && d.documents.some(row => row.grant && row.hasAdvancements)) {
      throw new Error("Features with native Advancements must be granted permanently. Use Apply Effect only for temporary bonuses.");
    }
    if (d.documents.some(row => !/^(Compendium\.[\w.\-]+\.|(?:Actor|Item|ActiveEffect)\.)/.test(row.uuid))) {
      throw new Error("Reward sources must be World documents or Compendium documents.");
    }
    return d;
  }

  static async validateSources(benefits) {
    for (const benefit of benefits ?? []) {
      const d = this.validate(benefit?.delivery);
      if (!d.documents.length) continue;
      const sources = await this.#sourceDocuments(d);
      if (d.target === "group-inventory" && d.documents.some(row => row.kind !== "Item" || row.applyEffect)) {
        throw new Error(`${benefit.name}: group inventory supports Item grants only.`);
      }
      for (let i = 0; i < sources.length; i++) {
        const source = sources[i], row = d.documents[i];
        if (d.duration === "temporary" && row.grant && RewardSourceAnalyzer.hasAdvancements(source)) {
          throw new Error(`${source.name} has native Advancements and cannot be granted temporarily. Choose Permanent or Apply Effect only.`);
        }
        if (row.applyEffect && row.kind === "Item") {
          const effects = await RewardSourceAnalyzer.availableEffects(source);
          if (!effects.some(effect => effect.uuid === row.effectUuid)) {
            throw new Error(`${source.name} has no matching executable Active Effect. Select a valid effect or disable Apply Effect.`);
          }
        }
      }
    }
    return true;
  }

  static async requiresNativeChoice(benefit) {
    const d = this.validate(benefit?.delivery);
    const sources = await this.#sourceDocuments(d);
    return sources.some((source, i) => d.documents[i].grant && RewardSourceAnalyzer.hasAdvancements(source));
  }

  static async nativeSources(benefit) {
    const d = this.validate(benefit?.delivery);
    const sources = await this.#sourceDocuments(d);
    return sources.flatMap((source, i) =>
      d.documents[i].grant && RewardSourceAnalyzer.hasAdvancements(source)
        ? [{ source, index: i, row: d.documents[i] }] : []);
  }

  static async #sourceDocuments(delivery) {
    const sources = [];
    for (const row of delivery.documents) {
      const document = await fromUuid(row.uuid);
      if (!document || document.documentName !== row.kind) {
        throw new Error(`Reward source ${row.name} is missing or is no longer a ${row.kind}.`);
      }
      sources.push(document);
    }
    return sources;
  }

  static #actorDocument(actor, kind, id) {
    return actor?.getEmbeddedDocument?.(kind, id)
      ?? (kind === "Item" ? actor?.items?.get?.(id) : actor?.effects?.get?.(id)) ?? null;
  }

  static findDocuments(key) {
    if (!game.user?.isGM || !key) return [];
    const matches = [];
    for (const actor of game.actors ?? []) {
      for (const [kind, collection] of [["Item", actor.items], ["ActiveEffect", actor.effects]]) {
        for (const doc of collection ?? []) {
          const flag = doc.getFlag?.(MODULE_ID, "rewardDelivery");
          if (flag?.key === key && flag?.partId) matches.push({ actor, doc, kind, flag });
        }
      }
    }
    return matches;
  }

  /**
   * Replace the source's own duration. Foundry v14 stores value/units/expiry and a
   * separate start record; v13 stores seconds and startTime. Null means permanent.
   */
  static #applyDuration(data, seconds, now) {
    if (Number(game.release?.generation) >= 14) {
      data.duration = { value: seconds, units: "seconds", expiry: null };
      // The copy starts now, not at the combat or time saved on the source.
      data.start = { combat: null, combatant: null, initiative: null, round: null, turn: null, time: now };
      return;
    }
    data.duration = {
      ...(data.duration ?? {}), startTime: seconds === null ? null : now, seconds,
      rounds: null, turns: null
    };
  }

  static #runtimeRecord(key) {
    return SettingsService.runtime().rewardDeliveries.find(row => row.key === key) ?? null;
  }

  static async #saveRecord(record) {
    await SettingsService.updateRuntime(runtime => {
      const rows = runtime.rewardDeliveries ?? [];
      const index = rows.findIndex(row => row.key === record.key);
      if (index >= 0) rows[index] = record;
      else rows.push(record);
      runtime.rewardDeliveries = rows.slice(-1000);
    });
  }

  static listHistory() {
    return (SettingsService.runtime().rewardDeliveries ?? []).slice().reverse();
  }

  static groupActors() {
    return Array.from(game.actors ?? []).filter(actor => actor.type === "group");
  }

  static requiresApproval(benefit) {
    const delivery = this.normalize(benefit?.delivery);
    return delivery.documents.length > 0 && delivery.target !== "self";
  }

  static async redeem({ actor, benefit, sourceId, recipients = null, requestedByUserId = "", nativeByGM = false, allowReview = false }) {
    if (!game.user?.isGM) throw new Error("Only a GM can deliver rewards.");
    const job = this.#queue.catch(() => {}).then(() => this.#redeemInternal({ actor, benefit, sourceId, recipients, requestedByUserId, nativeByGM, allowReview }));
    this.#queue = job.catch(() => {});
    return job;
  }

  static async #redeemInternal({ actor, benefit, sourceId, recipients, requestedByUserId, nativeByGM, allowReview }) {
    if (!actor || !benefit?.id || !sourceId) throw new Error("Invalid redemption request.");
    const config = SettingsService.get();
    const latestBenefit = config.benefits.find(row => row.id === benefit.id && !row.virtual);
    if (!latestBenefit) throw new Error("The benefit is no longer configured.");
    const cost = Number(latestBenefit.cost);
    if (!Number.isSafeInteger(cost) || cost < 1) throw new Error("Invalid reward cost.");
    const delivery = this.validate(latestBenefit.delivery);
    const previous = AccountService.ledger(actor).find(row => row.sourceId === sourceId);
    if (previous) return { entry: previous, balance: AccountService.balance(actor), alreadyCommitted: true, key: sourceId };
    if (!config.allowNegativeBalance && AccountService.balance(actor) < cost) throw new Error("Insufficient points at the time of redemption.");
    if (!delivery.documents.length) {
      // Preserve the original v0.6.0 informational redemption path: no new
      // documents or delivery bookkeeping are created for ordinary benefits.
      const who = requestedByUserId ? game.users.get(requestedByUserId)?.name : "";
      const committed = await AccountService.commit(actor, {
        delta: -cost, type: "redemption", title: latestBenefit.name,
        description: `${latestBenefit.description}${who ? ` (Requested by ${who}).` : ""}`,
        sourceId
      });
      return { entry: committed.entry ?? AccountService.ledger(actor).find(row => row.sourceId === sourceId),
        balance: AccountService.balance(actor), key: sourceId, delivered: 0 };
    }

    const targets = !delivery.documents.length ? [] : delivery.target === "self" ? [actor] :
      (Array.isArray(recipients) ? recipients.map(id => game.actors.get(id)).filter(Boolean) : []);
    if (delivery.documents.length && !targets.length) throw new Error("Select at least one valid reward recipient.");
    if (delivery.target === "group-inventory" && targets.some(target => target.type !== "group")) {
      throw new Error("Group inventory rewards must target a Group Actor.");
    }
    if (delivery.target === "group-inventory" && delivery.documents.some(doc => doc.kind !== "Item" || doc.applyEffect)) {
      throw new Error("Group inventory deliveries support Items only. Use Multiple Actors for Active Effects.");
    }
    if (targets.length !== new Set(targets.map(row => row.id)).size) throw new Error("Duplicate reward recipients are not allowed.");

    const sources = delivery.documents.length ? await this.#sourceDocuments(delivery) : [];
    await this.validateSources([{ name: latestBenefit.name, delivery }]);
    const now = Number(game.time?.worldTime ?? 0);
    const expiresAt = delivery.documents.length && delivery.duration === "temporary" ? now + delivery.seconds : null;
    const existing = this.#runtimeRecord(sourceId);
    if (existing && existing.status === "review" && !allowReview) throw new Error("This reward needs GM review before retrying; no new debit was made.");
    const record = existing ?? {
      id: randomId("delivery"), key: sourceId, actorId: actor.id, benefitId: latestBenefit.id,
      label: latestBenefit.name, requestedByUserId, createdAt: Date.now(),
      createdAtWorld: now, expiresAt, status: "preparing", documentCount: 0, transactionId: ""
    };
    record.status = "preparing";
    await this.#saveRecord(record);

    const created = [];
    let nativeCompleted = false;
    try {
      const presentParts = new Set(this.findDocuments(sourceId).map(match => match.flag.partId));
      // Non-Advancement deliveries first: they can be safely rolled back if a
      // later player choice is cancelled. Native character changes cannot.
      const grants = [];
      for (const target of targets) {
        for (let i = 0; i < sources.length; i++) {
          const source = sources[i], row = delivery.documents[i];
          const native = row.grant && RewardSourceAnalyzer.hasAdvancements(source);
          if (row.grant) {
            const partId = `${target.id}:${i}:item`;
            if (native) {
              grants.push({ target, source, partId });
            } else if (!presentParts.has(partId)) {
              const data = source.toObject();
              delete data._id; delete data.id; delete data.folder;
              data.flags = { ...(data.flags ?? {}), [MODULE_ID]: {
                ...(data.flags?.[MODULE_ID] ?? {}), rewardDelivery: {
                  key: sourceId, partId, sourceUuid: row.uuid,
                  createdForActorId: target.id, expiresAt, originalName: source.name
                }
              } };
              const documents = await target.createEmbeddedDocuments("Item", [data]);
              if (!documents?.length) throw new Error(`Foundry did not create ${source.name} on ${target.name}.`);
              created.push({ target, kind: "Item", id: documents[0].id });
              presentParts.add(partId);
            }
          }
          if (row.applyEffect) {
            const partId = `${target.id}:${i}:effect`;
            if (presentParts.has(partId)) continue;
            const effectSource = source.documentName === "ActiveEffect" ? source : await fromUuid(row.effectUuid);
            if (!effectSource || effectSource.documentName !== "ActiveEffect") {
              throw new Error(`A valid Active Effect could not be loaded from ${source.name}.`);
            }
            const data = effectSource.toObject();
            delete data._id; delete data.id; delete data.folder;
            data.disabled = false;
            data.transfer = false;
            this.#applyDuration(data, expiresAt === null ? null : delivery.seconds, now);
            data.flags = { ...(data.flags ?? {}), [MODULE_ID]: {
              ...(data.flags?.[MODULE_ID] ?? {}), rewardDelivery: {
                key: sourceId, partId, sourceUuid: effectSource.uuid,
                createdForActorId: target.id, expiresAt, originalName: effectSource.name
              }
            } };
            const documents = await target.createEmbeddedDocuments("ActiveEffect", [data]);
            if (!documents?.length) throw new Error(`Foundry did not apply ${effectSource.name} to ${target.name}.`);
            created.push({ target, kind: "ActiveEffect", id: documents[0].id });
            presentParts.add(partId);
          }
        }
      }
      for (const { target, source, partId } of grants) {
        if (presentParts.has(partId)) continue;
        if (requestedByUserId && !nativeByGM) {
          // The GM cannot display another user's choice dialog. The owner runs
          // native Advancement locally, then asks GM to finish the same ID.
          throw new Error(`Native Advancement pending for ${source.name}; resume on the player's character.`);
        }
        const granted = await NativeAdvancementService.grant({ actor: target, source, key: sourceId, partId });
        if (!granted.completed) throw new Error(`Native Advancement was cancelled for ${source.name}. Resumption is required.`);
        nativeCompleted = true;
        presentParts.add(partId);
      }
      const committed = await AccountService.commit(actor, {
        delta: -cost, type: "redemption", title: latestBenefit.name,
        description: `${latestBenefit.description}${requestedByUserId ? " (Player request)" : ""}`,
        sourceId
      });
      const entry = committed.entry ?? AccountService.ledger(actor).find(row => row.sourceId === sourceId);
      if (!entry) throw new Error("The redemption ledger entry could not be verified.");
      record.status = "active";
      record.transactionId = entry.id;
      record.documentCount = this.findDocuments(sourceId).length;
      record.expiresAt = expiresAt;
      record.targetType = delivery.target;
      await this.#saveRecord(record);
      return { entry, balance: AccountService.balance(actor), key: sourceId, delivered: record.documentCount };
    } catch (error) {
      // If debit was committed but the metadata write failed, never remove the
      // delivered documents or silently issue a second debit. Flag for review.
      const debit = AccountService.ledger(actor).find(row => row.sourceId === sourceId);
      if (debit) {
        record.status = "review";
        record.transactionId = debit.id;
        await this.#saveRecord(record).catch(() => {});
        throw new Error(`Points were debited but delivery needs GM review: ${error.message}`);
      }
      let rollbackFailed = false;
      for (const { target, kind, id } of created.reverse()) {
        try { await target.deleteEmbeddedDocuments(kind, [id]); }
        catch (cleanupError) { rollbackFailed = true; console.error(`${MODULE_ID} | Reward cleanup failed`, cleanupError); }
      }
      record.status = (rollbackFailed || nativeCompleted) ? "review" : "failed";
      await this.#saveRecord(record).catch(() => {});
      throw error;
    }
  }

  static async removeDelivered(key, { allowModified = false } = {}) {
    if (!game.user?.isGM) throw new Error("Only a GM can remove delivered rewards.");
    const matches = this.findDocuments(key);
    const issues = [];
    for (const { actor, doc, kind } of matches) {
      const flag = doc.getFlag(MODULE_ID, "rewardDelivery");
      if (flag?.nativeAdvancement) {
        issues.push(`${doc.name}: native Advancement modified the character; GM must review manual reversal`);
        continue;
      }
      if (flag.key !== key || flag.createdForActorId !== actor.id) {
        issues.push(`${doc.name}: moved or ownership changed`); continue;
      }
      // Do not automatically remove a modified permanent reward during Refund.
      // Explicit GM review can override this check. Timed expiry always follows
      // the exact flagged copy, never a same-name document.
      const modified = Number(doc._stats?.modifiedTime || 0) > Number(doc._stats?.createdTime || 0) + 2000;
      if (!allowModified && modified) { issues.push(`${doc.name}: modified since delivery`); continue; }
      try { await actor.deleteEmbeddedDocuments(kind, [doc.id]); }
      catch (error) { issues.push(`${doc.name}: ${error.message}`); }
    }
    const record = this.#runtimeRecord(key);
    if (record) { record.status = issues.length ? "review" : "removed"; await this.#saveRecord(record); }
    return { removed: matches.length - issues.length, issues };
  }

  static async refundDelivery(key) {
    return this.removeDelivered(key, { allowModified: false });
  }

  /** Returns a problem to report, or an empty string. The system may remove an expired effect first. */
  static async #deleteExpired(actor, kind, doc) {
    try { await actor.deleteEmbeddedDocuments(kind, [doc.id]); }
    catch (error) {
      if (this.#actorDocument(actor, kind, doc.id)) return `${doc.name}: ${error.message}`;
    }
    return "";
  }

  static async sweepExpired() {
    if (!game.user?.isGM || this.#sweeping) return;
    // Only the primary active GM handles automatic removals.
    const gms = Array.from(game.users ?? []).filter(user => user.isGM && user.active).sort((a, b) => a.id.localeCompare(b.id));
    if (gms[0]?.id !== game.user.id) return;
    this.#sweeping = true;
    try {
      const now = Number(game.time?.worldTime ?? 0);
      for (const row of SettingsService.runtime().rewardDeliveries ?? []) {
        if (row.status !== "active" || row.expiresAt === null || !Number.isFinite(Number(row.expiresAt)) || now < row.expiresAt) continue;
        const matches = this.findDocuments(row.key);
        const issues = [];
        for (const { actor, doc, kind, flag } of matches) {
          if (flag.createdForActorId !== actor.id) { issues.push(`${doc.name}: moved to another Actor`); continue; }
          if (!Number.isFinite(Number(flag.expiresAt)) || now < flag.expiresAt) continue;
          const issue = await this.#deleteExpired(actor, kind, doc);
          if (issue) issues.push(issue);
        }
        const current = this.#runtimeRecord(row.key);
        if (current) {
          current.status = issues.length ? "review" : "expired";
          await this.#saveRecord(current);
        }
        if (issues.length) console.warn(`${MODULE_ID} | Expiration needs GM review`, issues);
      }
      // The delivered copy carries its own expiry, so a missing or reviewed
      // delivery record can never leave a temporary reward on the Actor forever.
      for (const actor of game.actors ?? []) {
        for (const [kind, collection] of [["Item", actor.items], ["ActiveEffect", actor.effects]]) {
          for (const doc of Array.from(collection ?? [])) {
            const flag = doc.getFlag?.(MODULE_ID, "rewardDelivery");
            if (!flag?.key || typeof flag.expiresAt !== "number" || now < flag.expiresAt) continue;
            if (flag.createdForActorId !== actor.id) continue;
            const issue = await this.#deleteExpired(actor, kind, doc);
            if (issue) console.warn(`${MODULE_ID} | Expiration needs GM review`, issue);
          }
        }
      }
    } finally { this.#sweeping = false; }
  }
}
