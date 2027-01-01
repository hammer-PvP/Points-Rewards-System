# Polls, Points & Rewards

**Polls, Points & Rewards** is a configurable, system-agnostic Foundry VTT module for reusable polls, player point tracking, GM point awards, redeemable rewards, transaction history, and account recovery. Its core logic relies on Foundry Users, Actors, ownership, folders, World settings, sockets, and Chat rather than D&D-specific character data.

The module ID remains **`points-and-rewards`**.

## Built-in Presets and Player Journals

The Settings window has compact **Presets**, **Export All**, and **Import All** buttons in its internal header (not the Foundry title bar). The former large Portable Ecosystem Configuration panel is removed; existing JSON Export/Import functions and individual section controls are preserved.

The **Presets** browser provides four opt-in options (no preset, World document or reward data is created by installation/update):

| Preset | Locale | Voting Profiles | GM Give Point Reasons | Redeem Benefits |
|---|---|---:|---:|---:|
| Hammer's Profile | PT-BR | 1 (three end-of-session questions) | 3 | 10 |
| Hammer's Profile | EN | 1 | 3 | 10 |
| Optional 1 | PT-BR | 1 (single-winner MVP, GM resolves ties) | 6 | 23 |
| Optional 1 | EN | 1 | 6 | 23 |

The library shows the complete names, points, descriptions and restrictions on **Overview / Voting / Give Reasons / Benefits / Journals** tabs before the GM chooses Import. PT-BR presets have an explicit language disclaimer. They are regular editable World configurations, not hardcoded runtime rules. The settings editor also lists **Imported Preset Groups** for renaming. Reimporting a built-in preset only replaces entries tracked under an imported group with the **same complete name** (including language), after a confirmation. A group renamed by the GM remains untouched if the original is imported again. Unrelated presets and manually added records stay intact. Changes are staged in the Settings editor; **Save Settings** commits them. Existing JSON Import/Export continues to work separately.

By default the import option **Create Player Journals** is checked; uncheck it to import configuration alone. On Save Settings, with that option selected, the module creates native `JournalEntry` guides in the Journal Directory:

- PT-BR: `Pontos / Ganhando / Ganhando Pontos — <preset>` and `Pontos / Gastando / Gastando Pontos — <preset>`.
- EN: `Points / Earning / Earning Points — <preset>` and `Points / Spending / Spending Points — <preset>`.

Every generated guide is **Observer (read-only) for all players**; GMs can edit its content. Existing folders and documents are reused by their parent/identity rather than duplicated. Reimport **preserves the original Journal pages by default**; the optional **Update existing Player Journals** checkbox explicitly permits replacing their text. Journal guides list the earning and redemption catalog, show the Player Redemption sidebar/sheet workflow, and explain private redemption and GM Refund. Optional 1's **Encontro Fortuito / Fortuitous Encounter** is summarized within the 260-character benefit limit; the Journal contains expanded narrative guidance. The module records the transaction but does not automate D&D-specific mechanics.

## Eligibility 2.0 and Reward Delivery (v0.7.1)

This release was rebuilt starting from the supplied original **v0.6.0 ZIP**. It integrates the Eligibility 2.0/Reward Delivery expansion and the v0.7.1 corrective editor/Advancement workflow; **no v0.7.0 installation is required**. Existing v0.6.0 World data, accounts, ledger, presets and Journals remain compatible. Legacy benefits are informational until a GM attaches a delivery.

### Redeem Benefits editor

- **Edit** expands the selected benefit **in its existing position**, with the same complete fields for manually configured, preset-imported and newly created benefits. **Save Changes** collapses the editor and stages that row's data; **Cancel** discards changes to that row. As before, **Save Settings** persists the entire Settings window.
- **New Benefit** opens a **separate creation form at the top**. It does not add anything to the benefits list until **Save Benefit**, which appends the new benefit **to the end of the list**. New-form Cancel discards the draft.
- The old Handlebars benefit-only Name/Description/Cost template is removed. All entries use one canonical renderer and one serializer, preventing the loss of Reward Delivery fields when saving existing or imported presets.
- The GM can move, delete, and reorder benefits. Import/Export All and benefit-specific JSON preserve the new source action settings; older JSON files continue to load.

### Document analyzer and independent delivery options

Drop existing World or Compendium **Items or Active Effects** into Reward Delivery. Each source is inspected for its document class, D&D5e `Item.type`, embedded Active Effects, explicitly linked Activity effects and `system.advancement` entries; no spell effect is inferred from description text. Up to 12 document sources are supported per benefit.

| Source | Available behavior |
|---|---|
| Weapon, armor, potion, scroll or other ordinary Item | **Grant Item**: normal inventory copy, permanent or temporary; the game system handles the Item's uses, Activities and consumption |
| Spell (e.g., Bless) | Independent **Grant Spell** and **Apply Effect** checkboxes, including both if explicitly chosen |
| Direct Active Effect | **Apply Effect**: a copy of the effect is placed directly on the target Actor, without adding a Spell |
| Feat, Feature or Epic Boon with native D&D5e Advancements | **Permanent Grant** via native AdvancementManager and its choice UI; temporary grant is blocked. **Apply Effect only** is available when a valid real effect exists |

**Grant Spell** puts a copy in the Spellbook; it does not cast, trigger Activities or consume a slot during redemption. **Apply Effect** creates the chosen Active Effect directly on each approved recipient; it does **not** add the Spell Item to the Spellbook or simulate a cast. If an Item has no selectable valid effect, Apply Effect is unavailable. Item sources may reference one of their actual embedded/Activity-linked Active Effects. GM-configured time applies to delivered Items and effects, but native D&D5e special expiry conditions on effects may also apply and must be checked live.

**Permanent and temporary:** one benefit-level duration for all selected sources. For temporary awards choose seconds/minutes/hours/in-game days, measured against Foundry World time, not real time. A tagged copy expires and is removed only by its own unique reward ID; the service checks World time changes and on the primary GM's startup. Consumables remain consumable and are not made infinitely reusable by a permanent award. Native Advancements cannot be time-limited because changes to ability scores, proficiencies and granted items must not be reversed by guessing.

### Player choices and multiple recipients

- For self-targeted rewards with native D&D5e Advancements, the request starts in the existing Redeem window. The owning player completes the native AdvancementManager UI locally. The GM validates the resulting marked Item before any points are finally debited. If interrupted or cancelled, the existing Redeem window shows **Continue Redemption**, only while an incomplete native choice request exists.
- Native Advancement changes are permanent. A GM Refund **does not automatically remove or reverse them**, because attribute/trait choices may affect other character data. Such cases remain marked for GM review.
- Non-Advancement Item/Effect redemptions use the GM-mediated transaction path with idempotent keys. A collective award uses **GM-only recipients**, including optional NPCs; the requesting player cannot view GM-owned hidden Actors. For native Advancement within collective rewards, the **GM completes the native choices for selected targets** during approval.
- A request cancelled before native completion has no final debit; a completion/ledger failure after native choices is a **GM-review case**, not an automatic attribute rollback. Player balance and source eligibility are revalidated by the primary GM before transaction commitment.
- Pending requests are held on User flags, not a new permanent rewards menu. No background execution or unsupported extension-specific feat automation is included.

### Compatibility, testing and limitations

`module.json`: `minimum: "13"`, `verified: "14"`. Version 14 verification is a manifest declaration; the last build-specific live Foundry + D&D5e 6.x validation remains necessary. The **native AdvancementManager** and the available Active Effect definitions are specific to the active D&D5e version; if the system cannot provide a real native choice flow or a valid effect, the module refuses to fake the result. A player must be able to access a feat's source document to complete choices; otherwise GM intervention is needed. Other game systems retain the generic Item/ActiveEffect path without claiming D&D5e Advancement support.

For acceptance testing: import a preset and Edit an existing benefit; create and Cancel a new benefit; save New and verify it appends; drag Bless and test **Apply Effect only** versus **Grant Spell only** on a character that already knows Bless; verify attack/save changes in actual rolls; deliver a permanent Potion; expire a temporary Sword after two game days; approve a GM-only collective delivery; grant a feat with ASI and cancel/resume its native choice dialog; test refunds, exported JSON, World restart and two-client GM/Player authorizations. Automated mocked-service and browser-UI tests cannot substitute for live Foundry verification.

## Optional private player redemptions

A Player may enable **Hide redemption from other players** for an individual reward redemption. The checkbox is **OFF by default**. When enabled, the resulting redemption Chat Card is created as a native private whisper visible only to the requesting Player and all GMs (including offline GMs when they return). When disabled, the same card remains public as before. The benefit, point cost, ledger debit, Actor identity and GM-only **Refund** button work the same in either mode. Retrying an unanswered redemption retains the original request ID **and privacy choice**; it cannot publish a pending secret redemption publicly. A refund updates the original card and uses the existing private point-refund notification, without broadcasting the hidden redemption.

The module uses the modern `renderChatMessageHTML` hook for Chat Card controls on both supported Foundry V13 and V14; the deprecated `renderChatMessage` hook is no longer registered.

## Private points notifications

The **Notify Players of Point Adjustments** option in General Settings is enabled by default. Once a GM commits a Give Points award or Custom negative adjustment, a **private Chat whisper** goes to the linked Primary User and the GMs, showing the character, signed point amount, reason and optional description. A successful GM Refund of a Player Redemption also sends a private points-refunded notice. **Current/remaining point balances are not sent in these whispers.** Account-Wide batch awards notify once per committed account. Poll winner awards already have separate result announcements and do not produce this extra notification. Failed Chat delivery never reverses a successful ledger transaction.

## Core model

**Eligibility 2.0** offers three mutually exclusive live participant filters: manually checked Player Characters, a D&D5e Group Actor's current members, or the original direct Actor Folder. An existing World retains Folder mode unless the GM explicitly changes it. The new filter governs Polls, Give Points, Player Redemption eligibility, and Primary User normalization. Changing eligibility never moves, resets, or deletes World-stored point data. The module remains system-agnostic; manual mode can include owned Actors in other systems.

Foundry **Ownership** and the module's **Primary User** are intentionally separate:

- Foundry Ownership determines who can operate an Actor.
- Primary User is the persistent identity used for point-account grouping, poll eligibility, and self-vote rules.
- An Actor with exactly one non-GM Owner can be assigned automatically on first normalization.
- Multiple Owners or no Owner are surfaced for GM review.
- Once assigned, Primary User does not change automatically when Foundry permissions change.
- Changing Primary User never transfers a point balance.

This allows temporary Owner access to an absent player's character without changing the character's identity inside the module.

## Polls

The module supports multiple reusable **Voting Profiles**. The GM selects which profile to start from the GM Manager.

Each profile contains **1–8 questions** and can mix two question types:

### Actor Vote

Actor Vote choices are the eligible Actors from the configured folder.

- One choice per question.
- Compact short labels keep the player grid readable.
- Mouseover exposes the full question title and description.
- **Allow Self Voting** is configured per profile.
- When self voting is disabled, every Actor assigned to the current User as Primary User is blocked for that User.
- Actor Vote questions may award a non-negative number of points to the winner.
- `0` points makes the question informational without producing a point commit.

### Option Vote

Option Vote questions use GM-defined answers instead of Actors, for decisions such as:

- Advance / Retreat
- Help / Do Not Help
- Explore / Rest / Return

Each Option Vote has **2–8 custom answers**. Option Votes are informational and use `0` points.

### Tie handling

Each question has its own **GM resolves ties** policy.

- Enabled: a tied first place is presented to the GM for a deciding vote before finalization.
- Disabled: the tie is accepted as the result.
- For an Actor Vote that awards points, every accepted first-place tie winner receives the full configured point award.

### Secret and public ballots

Ballot visibility is configured per Voting Profile.

- **Secret:** players see aggregate results only.
- **Public:** final results also list the voters behind each choice.
- The GM can review who voted for what from the active poll Manager in either mode.
- Individual votes are not broadcast live while players are still voting.

The GM can monitor completion, remind pending voters, finish early after confirmation, resolve configured ties, and finalize the poll. Point awards are committed only during finalization.

An active poll can also be **cancelled by the GM**, including before anybody votes. Cancellation discards the session ballots without awarding points, records a compact administrative cancellation audit entry, sends a cancellation notice to Chat, and does not alter the selected Voting Profile.

Existing pre-v0.2.0 Voting Categories are automatically normalized into a **Session Awards** Voting Profile.

## Point methods

### Account-Wide Points

One shared point balance belongs to each Primary User. All Actors assigned to that User display and spend from the same account.

Changing an Actor's Primary User makes that Actor use the new User's existing shared account. No balance is moved automatically.

### Character-Based Points

Each Actor subaccount has its own independent balance and ledger. Changing Primary User reorganizes the Actor under a different User identity while preserving that Actor's points.

### Point-method conversion

The GM may switch methods with a conversion preview:

- **Account-Wide → Character-Based:** divide the User balance equally among linked characters and round down.
- **Character-Based → Account-Wide:** sum the linked character balances into the User account.

## Give Points

The GM Manager supports both single and batch awards.

- Select one or many recipients with a checkbox multi-select.
- Reusable **Give Point Reasons** have title, optional description, and a positive point value.
- A **Custom** reason is always available for signed GM adjustments: a positive integer awards points, while a negative integer removes points from each selected account. A zero value is not allowed.
- Saved Give Point Reasons remain positive-only. Custom deductions include a signed preview and confirmation, are recorded as their own ledger movements, and respect the World setting for negative balances.
- Character-Based mode creates an individual commit per selected Actor.
- Account-Wide mode deduplicates Actors that share the same Primary User so one batch award cannot accidentally credit the same shared account twice.
- Every award is recorded in the ledger.

If no saved reason exists, an editable symbolic **Default +1** row is shown until the GM saves a real reason.

## Redeem Benefits

Benefits are always preconfigured and are redeemed one Actor at a time. The GM can redeem directly, or an eligible player can initiate a self-service redemption through the sidebar.

- Name, description, and positive cost are required.
- There is no Custom redemption.
- Selecting a benefit now previews its configured **effect/description before confirmation**.
- The projected **After redemption** balance is shown below the effect preview.
- By default, unaffordable benefits are unavailable.
- Optional negative balances allow a GM to intentionally create point debt with a clear warning.
- Redemption writes a negative ledger entry and posts a Chat announcement with Actor, benefit, description, cost, and who initiated the redemption. Remaining balance is private by default; the GM can explicitly enable balance disclosure in General settings.

Players use the **award icon directly below Chat in the right sidebar** to open a lightweight redemption window. A player with several owned Actors linked to them as **Primary User** selects the character that will be named in the Chat announcement. The same window opens preselected from the Points tab on a D&D5e character sheet or from the generic Points ledger on other systems.

Player self-service redemption always rechecks current Actor ownership, Primary User binding, the configured benefit, current balance, and negative-balance policy on the GM client before committing. It debits the authoritative World ledger, then publishes a Chat Card displaying character, benefit, effect, cost, and the requesting player. The card uses the redeeming Actor as its speaker while preserving the real GM commit author. Remaining balance is hidden unless the GM enables its public display. On that card, a **GM-only Refund** action creates an idempotent ledger reversal without removing the original debit. A GM needs to be online to process self-service redemption requests. Player and GM computer clocks are not compared when approving redemption requests; repeated submissions of one unanswered request reuse the same transaction identifier to avoid duplicate debits. Actor control granted only temporarily to someone who is not the Actor's Primary User does not grant access to that character's point account.

If no saved benefit exists, an editable symbolic **Default / 1 point** benefit is shown until the GM saves a real benefit. Virtual defaults are never redeemable.

## Player point view

Players can see their current balance and the latest **10 point movements**.

- D&D5e character sheets receive icon-only Points access using the module's `fa-award` icon.
- The D&D5e integration keeps the module's Points surface separate from the system's native tab controller so opening Points does not replace or invalidate native sheet tabs.
- **Tidy 5e Sheets** character sheets receive a **Points & Rewards** tab registered through Tidy's public API, with the same balance, recent movements and Redeem Benefit button. If the tab selection was customized in Tidy, add the new tab there; **Points & Rewards** in the sheet's header menu opens the ledger either way. Tidy is optional.
- Other systems use a safe fallback on genuine Actor sheets that opens the same ledger view; unrelated applications and child dialogs are never decorated.
- The ledger shows positive/negative movements, reasons, dates, and debt state.

## World storage and data safety

Point data is authoritative in hidden **World-scoped module data**, not in player-editable Actor/User point flags.

- User accounts receive persistent module account IDs.
- Actor subaccounts receive persistent module subaccount IDs.
- Foundry User/Actor IDs are links rather than the permanent identity of point accounts.
- Last-known names are retained for recovery/audit context.
- Primary User changes have their own identity-change audit trail.
- Legacy v0.0.1 point flags are imported once and retained as legacy data rather than silently deleted.
- World state is revisioned, stale-write protected, post-write verified, and backed up before writes/upgrades.
- Integrity uses a deterministic client-independent `FNV-1A-32` fingerprint.
- Legacy SHA-256 and `fnv1a-*` fingerprints from earlier releases are validated in their original format and normalized without discarding valid World data.

If an Actor/User disappears, the point account can remain recoverable as an orphan rather than disappearing with the document.

## Transfer and recovery

The GM Manager includes a deliberately discreet icon-only **Transfer Points** tab (`⇄`). Daily-use tabs retain the 30% / 30% / 30% / 10% layout.

- Source and destination may be compatible active or orphaned accounts.
- The source's entire balance is transferred.
- Existing destination points are added to, never overwritten.
- Both sides receive linked ledger entries using one Transfer ID.
- A zeroed orphan source is removed from active data after a successful full transfer.
- A minimal audit tombstone is retained so the origin remains traceable.

Changing Primary User never performs a balance transfer; explicit balance movement belongs to this Transfer tool.

## User / Actor Normalization

Settings include a dedicated normalization view showing:

- Actor
- current Foundry Owners
- Primary User
- normalization status

Primary User is the stable identity used by Account-Wide grouping and poll self-vote rules, even when Foundry Ownership is temporarily changed.

## Portable ecosystem configuration

Reusable ecosystem configuration can be exported/imported as versioned JSON.

Exportable sections:

- **Voting Profiles** — including questions, types, options, order, points, tie policy, self-vote policy, and ballot visibility
- **Give Point Reasons**
- **Redeem Benefits**

Controls are available individually and through **Export All / Import All**. Imports support **Replace** or **Merge** and remain in the Settings window for review until **Save Settings** is clicked.

Current imports remain backward compatible with v0.1.0 Voting Categories exports by converting them into a Session Awards profile during import.

Portable exports deliberately exclude:

- Actors and Users
- Primary User assignments
- Actor Folder selection
- point balances and ledgers
- World State/backups
- orphaned accounts and recovery data

The export routine prefers Foundry's own local-file saver when available and keeps a browser Blob fallback for compatibility. Import behavior remains intentionally conservative because the existing importer is already stable.

## Configuration

The Settings application currently covers:

- Player Actor Folder
- Point Method
- User / Actor Normalization and Primary User assignment
- Negative Balance policy
- Chat-result and sheet-display options
- Voting Profiles
- Give Point Reasons
- Redeem Benefits
- Portable Export / Import

## GM access and interface conventions

- The GM opens the main Manager from the **Polls, Points & Rewards** button in the Actor Directory.
- The UI follows the visual/behavioral conventions of the Hammer-PvP Foundry suite.
- Built-in Foundry / Font Awesome icons are preferred over external icon assets.
- Working state is preserved instead of aggressively rerendering/resetting forms and menus.
- **Support the Creator → Buy Me a Coffee** remains separate from the functional Manager.

## Compatibility

- Foundry VTT: targeted for **v13 and v14**.
- Poll, point, account, reward, transfer, and recovery core logic is system-agnostic.
- D&D5e receives the initial dedicated character-sheet Points integration.
- Tidy 5e Sheets (optional): character sheets, through its `tidy5e-sheet.ready` API.

## Support

**Buy Me a Coffee:** https://buymeacoffee.com/hammer.pvp

## Issues

https://github.com/hammer-PvP/Points-Rewards-System/issues
