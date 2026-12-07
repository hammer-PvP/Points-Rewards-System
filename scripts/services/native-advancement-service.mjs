import { MODULE_ID } from "../constants.mjs";
import { RewardSourceAnalyzer } from "./reward-source-analyzer.mjs";

/** D&D5e-owned character decisions: never synthesize ASI/Traits ourselves. */
export class NativeAdvancementService {
  static #busy = false;

  static async grant({ actor, source, key, partId, expiresAt = null }) {
    if (!actor || !source || game.system?.id !== "dnd5e") {
      throw new Error("Native Advancements require a D&D5e Actor and Item.");
    }
    if (!RewardSourceAnalyzer.hasAdvancements(source)) throw new Error("Source does not contain native Advancements.");
    if (expiresAt != null) throw new Error("A native Advancement can only be granted permanently.");
    if (!actor.canUserModify?.(game.user, "update")) {
      throw new Error("The current user cannot modify this character to complete the Advancement.");
    }
    const existing = Array.from(actor.items ?? []).find(item => item.getFlag?.(MODULE_ID, "rewardDelivery")?.partId === partId
      && item.getFlag?.(MODULE_ID, "rewardDelivery")?.key === key);
    if (existing) return { completed: true, item: existing, resumed: true };
    if (this.#busy) throw new Error("Complete the other D&D5e Advancement window first.");
    const Manager = globalThis.dnd5e?.applications?.advancement?.AdvancementManager;
    if (typeof Manager?.forNewItem !== "function") throw new Error("The native D&D5e AdvancementManager is unavailable. No points were debited.");
    const data = source.toObject();
    delete data._id; delete data.id; delete data.folder;
    data.flags = { ...(data.flags ?? {}), [MODULE_ID]: {
      ...(data.flags?.[MODULE_ID] ?? {}), rewardDelivery: {
        key, partId, sourceUuid: source.uuid, createdForActorId: actor.id,
        expiresAt: null, originalName: source.name, nativeAdvancement: true
      }
    } };
    const manager = Manager.forNewItem(actor, data, {
      automaticApplication: false, showVisualizer: true,
      window: { title: `Reward Choices — ${source.name}` }
    });
    if (!manager?.steps?.length) {
      throw new Error(`The native D&D5e manager could not prepare Advancement choices for ${source.name}. No silent grant was performed.`);
    }
    this.#busy = true;
    try {
      const result = await new Promise((resolve, reject) => {
        let settled = false;
        let completion = null, closeV2 = null, closeLegacy = null;
        const settle = (value, error = null) => {
          if (settled) return;
          settled = true;
          if (completion !== null) Hooks.off("dnd5e.advancementManagerComplete", completion);
          if (closeV2 !== null) Hooks.off("closeApplicationV2", closeV2);
          if (closeLegacy !== null) Hooks.off("closeApplication", closeLegacy);
          error ? reject(error) : resolve(value);
        };
        completion = Hooks.on("dnd5e.advancementManagerComplete", completedManager => {
          if (completedManager !== manager) return;
          // Completion is emitted after D&D5e has committed the Actor/Item changes.
          settle({ completed: true });
        });
        const onClose = closedManager => {
          if (closedManager !== manager) return;
          // Core close can occur immediately after completion; settle next turn.
          queueMicrotask(() => settle({ completed: false, cancelled: true }));
        };
        closeV2 = Hooks.on("closeApplicationV2", onClose);
        closeLegacy = Hooks.on("closeApplication", onClose);
        try { manager.render(true); }
        catch (error) { settle(null, error); }
      });
      if (!result.completed) return result;
      const item = Array.from(actor.items ?? []).find(row => {
        const flag = row.getFlag?.(MODULE_ID, "rewardDelivery");
        return flag?.key === key && flag?.partId === partId && flag.createdForActorId === actor.id;
      });
      if (!item) throw new Error(`Advancement completed but the marked ${source.name} Item was not found; GM review required.`);
      return { completed: true, item };
    } finally { this.#busy = false; }
  }
}
