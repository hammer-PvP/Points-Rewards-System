/** Live Actor eligibility filter. Never moves, creates or deletes point accounts. */
export class EligibilityService {
  static MODE = Object.freeze({ FOLDER: "folder", MANUAL: "manual", GROUP: "group" });

  static playerCharacters() {
    return Array.from(game.actors ?? [])
      .filter(actor => {
        if (game.system?.id === "dnd5e") return actor.type === "character";
        return actor.type === "character" || Array.from(game.users ?? []).some(user =>
          !user.isGM && actor.testUserPermission?.(user, "OWNER"));
      })
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  static groups() {
    return Array.from(game.actors ?? []).filter(actor => actor.type === "group")
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  static groupMembers(group) {
    if (!group) return [];
    // D&D5e GroupActor system.members is an array of member records. Systems
    // may expose Actor documents or differently shaped membership references.
    const refs = Array.isArray(group.system?.members) ? group.system.members : [];
    const ids = new Set();
    for (const member of refs) {
      const raw = member?.actor ?? member?.actorId ?? member?.id ?? member?.uuid ?? member;
      const id = typeof raw === "string" ? raw.split(".").at(-1) :
        raw?.id ?? raw?._id ?? raw?.uuid?.split(".").at(-1);
      if (id) ids.add(String(id));
    }
    return Array.from(game.actors ?? []).filter(actor => ids.has(actor.id));
  }

  static actors(config) {
    const mode = Object.values(this.MODE).includes(config?.eligibilityMode) ? config.eligibilityMode : "folder";
    if (mode === "manual") {
      const ids = new Set(config?.eligibleActorIds ?? []);
      return this.playerCharacters().filter(actor => ids.has(actor.id));
    }
    if (mode === "group") {
      return this.groupMembers(game.actors?.get(config?.eligibilityGroupActorId ?? ""));
    }
    const folderId = String(config?.actorFolderId ?? "");
    if (!folderId) return [];
    // Original v0.6.0 behavior: direct membership, no recursive folder traversal.
    return Array.from(game.actors ?? []).filter(actor => actor.folder?.id === folderId);
  }
}
