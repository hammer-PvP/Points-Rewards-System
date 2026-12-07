/**
 * Reward-source inspection, kept separate from the system-agnostic ledger.
 * This never interprets a spell description as executable rules.
 */
export class RewardSourceAnalyzer {
  static advancementEntries(item) {
    if (item?.documentName !== "Item") return [];
    const raw = item.system?.advancement ?? {};
    const values = Array.isArray(raw) ? raw : (raw instanceof Map ? Array.from(raw.values()) : Object.values(raw));
    return values.filter(value => value && typeof value === "object" && value.type);
  }

  static hasAdvancements(item) {
    return this.advancementEntries(item).length > 0;
  }

  static category(item) {
    if (item?.documentName === "ActiveEffect") return "effect";
    if (item?.documentName !== "Item") return "unsupported";
    if (item.type === "spell") return "spell";
    if (["feat", "feature", "class", "subclass", "background", "race", "species"].includes(item.type)) return "feature";
    return "item";
  }

  static #effectsOnItem(item) {
    const effects = item?.effects?.contents ?? (item?.effects ? Array.from(item.effects) : []);
    return effects.filter(effect => effect?.documentName === "ActiveEffect");
  }

  /** Get only actual ActiveEffect sources (embedded or explicitly linked from Activities). */
  static async availableEffects(item) {
    if (item?.documentName === "ActiveEffect") return [{ uuid: item.uuid, name: item.name }];
    if (item?.documentName !== "Item") return [];
    const found = new Map();
    for (const effect of this.#effectsOnItem(item)) {
      if (effect.uuid) found.set(effect.uuid, { uuid: effect.uuid, name: effect.name });
    }
    // D&D5e Activity effects can reference Item-owned effects or Compendium
    // ActiveEffects. Only UUID/ID references explicitly present in the Activity
    // are considered; no implicit spellcasting, descriptions, or damage effects.
    const raw = item.system?.activities ?? {};
    const activities = Array.isArray(raw) ? raw : (raw instanceof Map ? Array.from(raw.values()) : Object.values(raw));
    const linked = new Set();
    const collect = value => {
      if (!value) return;
      if (typeof value === "string") {
        if (/^(Compendium\.|Item\.|Actor\.|ActiveEffect\.)/.test(value)) linked.add(value);
        else {
          const embedded = this.#effectsOnItem(item).find(effect => effect.id === value);
          if (embedded?.uuid) linked.add(embedded.uuid);
        }
      } else if (Array.isArray(value) || value instanceof Set) {
        for (const entry of value) collect(entry);
      } else if (typeof value === "object") {
        if (typeof value.uuid === "string") collect(value.uuid);
        else if (typeof value._id === "string") collect(value._id);
        else if (typeof value.id === "string") collect(value.id);
      }
    };
    for (const activity of activities) {
      const effects = activity?.effects ?? activity?.data?.effects;
      if (!effects) continue;
      // Activity schemas include effect entries or an effect collection.
      if (effects instanceof Set || Array.isArray(effects)) collect(effects);
      else if (typeof effects === "object") {
        for (const field of ["contents", "effects", "items", "applied", "references"]) collect(effects[field]);
        if (effects.uuid || effects.id || effects._id) collect(effects);
      }
    }
    for (const uuid of linked) {
      if (found.has(uuid)) continue;
      try {
        const effect = await fromUuid(uuid);
        if (effect?.documentName === "ActiveEffect") found.set(uuid, { uuid, name: effect.name });
      } catch (error) { console.debug("points-and-rewards | Unavailable Activity effect reference", uuid, error); }
    }
    return Array.from(found.values());
  }

  static async analyze(item) {
    const category = this.category(item);
    const effectOptions = await this.availableEffects(item);
    const advancementTypes = this.advancementEntries(item).map(entry => entry.type);
    return { category, itemType: item?.type ?? "", hasAdvancements: advancementTypes.length > 0,
      advancementTypes, effectOptions };
  }

  static normalizeActions(row) {
    const isEffect = row?.kind === "ActiveEffect";
    return {
      grant: isEffect ? false : row?.grant !== false,
      applyEffect: isEffect ? true : row?.applyEffect === true,
      effectUuid: isEffect ? String(row?.uuid ?? "") : String(row?.effectUuid ?? "")
    };
  }
}
