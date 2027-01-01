# Changelog

## 0.8.0 — Tidy 5e Sheets & Reliability

### Added

- **Tidy 5e Sheets** compatibility: character sheets receive a Points & Rewards tab through Tidy's public API, plus an entry in the sheet's header menu. Tidy remains optional.

### Fixed

- Simultaneous point changes no longer overwrite each other. Changes on one client run in turn; if another GM's client saves at the same moment, the overwritten point entry is restored automatically. Overwritten transfers, conversions and Primary User changes are reported to the GM instead.
- A Chat or account error while finalizing a poll no longer locks polling. An interrupted poll can be completed with **Finish Poll**, including polls already stuck from v0.7.1, without awarding points twice. Awards that fail are listed to the GM.
- Deleting or changing a benefit with a pending request no longer blocks the player. The GM can dismiss requests that can no longer be completed.
- A finished redemption no longer keeps an earlier "pending" marker, which could block the player after completing native Advancement choices.
- Public ballots now show voter names in the Chat result.
- A ballot received during a reward delivery no longer erases the delivery record. Temporary rewards also expire from their own data if the record is missing.
- On Foundry v14, delivered Active Effects use the duration configured in the benefit (or permanent) instead of also keeping the source effect's original duration.
- The Points tab on the default D&D5e sheet stays open when the sheet re-renders.

### QA

- Syntax validation and simulated Foundry tests only. **Not yet verified in a live Foundry World.**

## 0.7.1 — Reward Editor, Analyzer & Resumable Redemption

**Source baseline:** rebuilt from the supplied v0.6.0 package; this v0.7.1 distribution includes Eligibility 2.0 and the Reward Delivery features introduced conceptually in v0.7.0, without requiring v0.7.0 as an intermediate update.

### Fixed

- Unified benefit rendering for pre-existing/configured/preset-imported rewards and new rows. Existing benefits now expose complete Reward Delivery controls; saving no longer silently erases old delivery metadata due to missing form fields.
- Added an **Edit** action that expands/collapses the selected benefit in-place; **Save Changes** stages edits, **Cancel** restores the snapshot.
- Replaced the old bottom-append-on-click behavior with a separate, immediately visible **New Benefit** form. **Save Benefit** appends to the bottom only after validation; Cancel discards the draft.
- Reworked Spell Item handling: independent **Grant Spell** and **Apply Effect** actions, explicit Active Effect picker, source validation and no automatic spell grant when the GM wants only Bless's buff.
- Detected native Advancements in D&D5e Items and blocked temporary Grant; completed permanent grants through the system's native AdvancementManager rather than simple Item copy.
- Introduced a contextual **Continue Redemption** path for player-initiated native choices interrupted before completion, while preserving the same request key and no extra debit. Native Advancement grants are never automatically reversed by Refund.

### Preserved

- Eligibility 2.0 manual/Group Actor/folder modes, GM approval for group targets, private Chat, World-time expiry for ordinary Items/effects, ledger idempotency, transfer, Polls and all original v0.6.0 presets/Journals.
- Foundry compatibility declaration minimum 13 / verified 14; no arbitrary maximum and no automatic deployment to GitHub.

### QA

- Syntax validation of all production ES modules; controlled mocks for permanent Items, Bless effect-only/both modes, expiry, idempotent redemption, native advancement gating and manual-review refunds. Browser-emulated interactive settings flow exercised with mocked Foundry APIs. **Not yet homologated live in Foundry V14/D&D5e 6.x.**

## 0.7.0 — Eligibility 2.0 & Reward Delivery

### Added

- Three selectable eligibility modes: manual Player Character checkboxes, live Group Actor membership where supported, and the unchanged Actor Folder legacy method. Existing Worlds remain in Folder mode. Eligibility does not modify point accounts or Primary Users.
- Optional drag-and-drop Reward Delivery configuration in every Redeem Benefit: up to twelve referenced World/Compendium Items or Active Effects; permanent or configurable in-game time duration; redeeming Actor, GM-approved multiple Actors, or GM-approved Group Actor inventory.
- GM-only pending group-redemption queue and recipient picker, including NPCs; no target IDs or list of secret recipients is sent to the requesting Player. No points are charged for unapproved or rejected group rewards.
- Delivery records, embedded-document flags linked to the originating point transaction, time-based expiration and startup recovery, GM history view and review warnings for modified, missing or transferred rewards.
- Version 3 of the portable ecosystem JSON preserves reward-source/duration metadata; version 1 and 2 imports continue to be accepted as informational benefits.

### Preserved

- All old benefits without attached documents remain informational and use the original ledger/redemption flow.
- Account-Wide and Character-Based points, Refund idempotency, hidden player redemptions, Polls, preset imports, Journals, point notifications and existing GM controls.
- System-agnostic point core. No licensed D&D Item assets are bundled. D&D5e mechanics, Advancement and actual spell casting remain the responsibility of the game system.

### Compatibility and QA

- Manifest `minimum: "13"`, `verified: "14"` (all V14 builds in that generation). This is a compatibility declaration, not a substitute for live testing.
- Local mock validation: legacy/manual/group eligibility, single and multi-target delivery, permanent and temporary Items, expiring Active Effects, Group Actor inventory, permission/stock failure, partial rollback, repeated request IDs, hidden group Chat, and JSON v2→v3 compatibility. Live Foundry validation remains required.


## 0.6.0 — Built-in Presets & Player Journals

### Added

- **Built-in Presets** library with four manually importable data-only choices: Hammer's Profile and Optional 1, each in PT-BR and EN. The module remains unconfigured by these presets until a GM explicitly imports one; the underlying point-storage architecture is unchanged.
- Full preview of all voting questions, award reasons, benefits, descriptions and costs before import. PT-BR variants identify their language. Presets are loaded on demand from packaged JSON assets and validated with the existing ecosystem schema v2 importer.
- Editable **Imported Preset Groups** with name-based reimport protection: replacing the same full name touches only member records tracked for that group, while other groups and manual configuration remain untouched. Rename creates a distinct target, so importing the original name again preserves the renamed copy. Confirmation precedes replacement; Save Settings commits staged changes.
- Optional native **Player Journals**, checked by default, with folder trees `Pontos/Ganhando,Gastando` for PT-BR and `Points/Earning,Spending` for EN. Guide contents reflect each preset, including redemption steps, private Chat option, and catalog. All players receive Observer/read-only access; GMs may edit. Reimports reuse existing folders/guides and preserve edited Journal text unless an explicit update checkbox is selected.

### Changed

- Moved global **Export All / Import All** to the internal Settings header and added **Presets** beside them, removing the large Portable Ecosystem Configuration card from General. Existing individual section Import/Export actions remain available.
- Polished PT-BR/EN preset grammar while preserving points, costs, restrictions and effect semantics. **Encontro Fortuito / Fortuitous Encounter** uses the approved short description in Redemption and the full explanation in the Journal.

### Unchanged

- World State, accounts, Primary User, ledgers, point grants/adjustments, redemptions/Refund, Polls, voting tie rules, notification privacy and generic system compatibility. Built-in sets contain no Actors, Users, point balances or transactional data.

## 0.5.2 — Hidden Player Redemption & Chat Hook Compatibility

### Added

- Optional **Hide redemption from other players** checkbox in the existing Player Redeem Benefit window, unchecked by default. Enabled redemptions are created directly as native Chat whispers addressed to the requesting Player and every GM; unchecked redemptions remain public.
- Private/public selection is stored on the specific player request and audit flag. Retries retain the original request ID and original privacy selection, preventing accidental disclosure or duplicated ledger charges.
- The GM-only Refund control, ledger reversal and existing private points-refunded notification also work on secret Chat Cards without broadcasting the redemption.

### Fixed

- Removed the deprecated `renderChatMessage` registration; `PlayerRedemptionService.decorateChat` now runs exclusively on the Foundry V13/V14 `renderChatMessageHTML` hook using its `HTMLElement` argument. No duplicated legacy hook registrations.

### Unchanged

- Account storage, Primary User/Owner authorization, Point Methods, balance/debt policies, ledger, idempotency, GM Manager redemptions, voting, notifications, migration and configuration export/import remain unchanged. No new global setting is needed.

## 0.5.1 — Player Redemption Reliability Hotfix

### Fixed

- Removed the GM-side 120-second redemption expiration and the negative-age rejection that incorrectly treated differences between a player's computer clock and the GM's clock as an expired request. Ownership, Primary User, configured benefit, cost, balance and negative-balance policy still determine whether a redemption is authorized.
- Removed the player's time-based gate for outstanding redemption requests. Retrying the **same** Actor/benefit while a request is unanswered now reuses the original request ID, with a new attempt marker to trigger processing; different requests remain blocked until the prior one is acknowledged.
- Preserved idempotent ledger writes (source ID per redemption), player acknowledgement, public Chat Card and GM Refund behavior. No clock synchronization is required.

### Unchanged

- No changes to Polls, point awards, notifications, World storage, Primary User bindings, refunds, voting cancellation or portable configuration. The 25-second client wait is a non-final status notification, not a request expiration or permission check.


## 0.5.0 — Private Point Notifications & Voting Cancellation

### Added

- **Notify Players of Point Adjustments** (World setting, default ON): private Chat whisper to the receiving Primary User and GMs after each successful GM Give Points commit, including positive preset awards, positive Custom amounts, and negative Custom adjustments. Cards show the Actor, signed amount, title/reason, optional description, and point method when account-wide; **no remaining balance is sent in the Chat message**.
- The GM-only **Refund** action on a Player Redemption Chat Card now sends a private **Points Refunded** notification following a successful reversal, describing the redeemed benefit. Existing public redemption announcement and Refund logic remain intact.
- Notification de-duplication tied to the committed transaction ID and scoped to affected accounts, so batch Give Points does not duplicate shared Account-Wide balances. Chat failures never roll back a successful ledger commit.
- **Cancel Voting** control on an active poll, available even with zero submitted ballots. A GM confirms cancellation; ballots are discarded, no award commits are created, a minimal cancellation audit record is preserved, late votes are rejected, voters' open poll windows close, and a public cancellation message is posted. Voting Profiles are unchanged.

### Unchanged

- No new notifications for poll winner awards (the existing poll results already announce them), transfers, or point-method migrations.
- No visible-history reset or ledger deletion. Point accounting, Primary User bindings, benefits, World storage, export/import and player redemption remain unchanged.

## 0.4.3 — Player Redemption Acknowledgement Hotfix

### Fixed

- A player's successful self-service redemption could display a red `undefined` notification even though the GM had already committed the debit and published the Chat Card. The `updateUser` hook can contain only changed fields of `redemptionResult`; the player now reads the **complete stored result** from their User document, matching it to the pending request ID before displaying the acknowledgement.
- Player redemption notifications now use a safe readable fallback if a confirmation arrives without message text, rather than showing `undefined`.

### Unchanged

- No changes to point calculation, ledger commits, Actor/Primary User permissions, World State, Chat Cards, Refund, Polls, GM Give Points, or export/import.
- Community suggestions for private points-earned notifications and non-destructive history cleanup remain outside this hotfix.

## 0.4.2 — GM Custom Signed Point Adjustments

### Changed

- The existing **Give Points → Custom** amount now accepts non-zero signed whole numbers, allowing a GM to correct a balance by entering `-5` without creating a new fixed reason, benefit, or separate adjustment screen.
- The Custom preview and confirmation display the actual signed amount; deductions are confirmed explicitly and recorded as negative `adjustment` commits with the GM's own reason and description.
- Negative Custom adjustments respect **Allow Negative Balance**, including validating the recipient balances before a batch and again after the confirmation dialog. No selected account is charged if a pre-check fails.
- The Custom preview updates on every input, including when the GM changes a negative value several times.

### Unchanged

- Existing saved **Give Point Reasons** remain positive-only and behave exactly as before. The account method, deduplication for shared accounts, ledger, voting, rewards, player redemption, Chat Cards, Refund, and all other module functionality are unchanged.

## 0.4.1 — Redemption Chat & Sidebar UX Polish

### Fixed

- Removed inherited Font Awesome Chat icon classes from the player redemption sidebar button; only the module's native-sized `fa-award` icon is displayed.
- Standardized GM and player redemption announcements using a single readable Chat Card layout with separate Character, Benefit, Effect, Cost and Redeemed by fields.
- Player redemption Chat announcements use the redeeming Actor as the speaker, while the GM remains the actual document creator and authorized World-ledger committer. Each card identifies whether the action came from a Player or GM.

### Added

- World setting **Show Remaining Balance in Redemption Chat Cards** (default OFF), applying consistently to both player-initiated and GM-initiated redemptions. When OFF, neither the remaining balance nor negative-balance/debt detail is emitted in the public Chat Card content. Benefit cost remains public.

### Unchanged

- No changes to point accounting, World storage, Voting Profiles, benefits, identity bindings, request authorization, or GM-only Refund/reversal behavior.


## 0.4.0 — Player Self-Service Reward Redemption

### Added

- Player-facing Redeem Benefit window, reached through the right sidebar immediately after Chat or from the existing Points sheet/ledger view.
- Actor selector resolved from current Owner permissions **and** persistent Primary User identity, using the configured World accounts and existing Point Method.
- Benefit description/cost/current balance/after-balance preview, insufficient-points guard, negative-balance warning, and final confirmation.
- GM-processed player redemption requests conveyed by server-authorized User document updates; a player cannot directly commit a point-balance change.
- Chat announcement identifying the redeeming character, benefit and effect, with a GM-only Refund button linked to the original transaction and guarded against double refunds.
- The existing configured catalog, World ledger, account resolution, and reversal rules are reused without migration.


## 0.3.0 — Release Candidate

Final release-candidate stabilization pass before the planned 1.0 release.

### Fixed

- Restricted Points sheet/header integration to actual **Actor Sheet** applications instead of any ApplicationV2 that happened to expose an Actor reference.
- Prevented the generic Points fallback control from appearing in D&D5e spell/activity dialogs, child applications, configuration windows, and other non-Actor windows.
- Prevented the Points ledger window from receiving a second Points button that opened another copy of itself.
- Prevented stray Points controls from shifting native window-header controls such as the close button.
- Added explicit ActorSheetV2 and legacy ActorSheet guards so the system-agnostic fallback remains available on genuine Actor sheets without leaking into unrelated applications.
- Avoided duplicate fallback controls on ApplicationV2 Actor sheets by using Foundry's native header-control path there and reserving direct DOM fallback injection for legacy Actor sheets.

### Changed

- No point rules, voting behavior, rewards, account storage, transfer logic, migration rules, or portable configuration formats changed in this release candidate.
- README remains the current capability overview; version history remains in this CHANGELOG.

## 0.2.0

Poll-engine expansion and stability/polish release.

### Added

- Multiple reusable **Voting Profiles** selectable by the GM before a poll starts.
- Profiles support **1–8 questions** and may mix Actor Vote and custom Option Vote questions.
- Actor Vote questions can use `0` points for informational polls or award points to winners.
- Option Vote questions support **2–8 GM-defined answers** and remain informational at `0` points.
- Per-question **GM resolves ties** policy. When disabled, first-place ties are accepted; point-awarding Actor Votes grant the configured award to every accepted tied winner.
- Per-profile **Secret / Public ballots**. Public polls reveal voter names only in the finalized results, while Secret polls publish aggregate totals only.
- GM-only active-poll ballot detail view showing who voted for what before finalization.
- Benefit effect/description preview in **Redeem Benefit** before the GM confirms the purchase.
- Export/import schema v2 for Voting Profiles, including question types, answer options, order, point values, tie policy, self-vote policy, and ballot visibility.

### Fixed

- Reworked the D&D5e Points sheet integration so the module no longer takes over the system's native tab state. This addresses first-open blank Points content, native tabs becoming blank after visiting Points, semi-rendered returns, and stale Points tab UI state.
- The Points sheet icon tooltip no longer embeds a cached balance value; the visible Points panel always reads the current account state.
- Improved JSON export behavior by preferring Foundry's local-file save helper before using the legacy Blob/download fallback.

### Changed

- Display name changed from **Points & Rewards System** to **Polls, Points & Rewards**. The module ID remains `points-and-rewards`.
- The former single Voting Categories configuration is normalized into a default **Session Awards** Voting Profile on upgrade.
- v0.1.0 Voting Categories JSON exports remain importable and are converted into a Session Awards profile.
- Voting results, tie resolution, and automatic point commits now operate per question inside the selected Voting Profile.
- README updated as the current v0.2.0 capability overview; version history remains in this CHANGELOG.

## 0.1.0

Portable configuration and cross-client World-integrity stabilization release.

### Added

- JSON **Export All / Import All** for Voting Categories, Give Point Reasons, and Redeem Benefits.
- Individual JSON Export / Import controls in each of those three Settings sections.
- Schema-versioned portable ecosystem export format that deliberately excludes Users, Actors, Primary User assignments, point accounts, ledgers, folders, World State, and recovery data.
- Import validation before any configuration is applied.
- Import modes for **Replace** and **Merge**; merge deduplicates reusable entries and enforces the 8-category voting limit.
- Imported configuration remains unsaved in the current Settings window until the GM reviews it and clicks **Save Settings**.

### Fixed

- Fixed false `world-data integrity mismatch` warnings when the same World was opened through different client environments such as Foundry Desktop and external browsers.
- Integrity verification no longer chooses a different fingerprint algorithm based on WebCrypto availability or secure-context behavior.
- Legacy v0.0.2/v0.0.3 SHA-256 fingerprints and `fnv1a-*` fallback fingerprints are verified deterministically and upgraded to the portable v0.1.0 integrity format without discarding World data.

### Changed

- New World writes use a deterministic `FNV-1A-32` integrity fingerprint implemented entirely by the module, producing the same result in Foundry Desktop, Chrome-family browsers, Firefox-family browsers, HTTP, HTTPS, and localhost contexts.
- World schema advanced to version 3 to normalize portable integrity metadata while preserving the previous persisted state as the rotating backup during upgrade.
- README remains a current capability overview; release-by-release history remains in this CHANGELOG.

## 0.0.3

Primary User identity and User/Actor normalization patch.

### Added

- New **User / Actor Normalization** section in module Settings.
- Persistent **Primary User** assignment for every tracked Actor.
- Automatic initial assignment when an Actor has exactly one non-GM Owner.
- Review states for `Normalized`, `Multiple Owners`, `Unassigned`, and missing-User links.
- GM-editable Primary User dropdowns using the non-GM Users in the World.
- World-stored Primary User identity snapshots and an identity-change audit trail.
- Safe World schema upgrade from v0.0.2 that verifies the previous persisted fingerprint before normalizing the new schema and preserves the prior stored state as backup.

### Changed

- Foundry Ownership now controls only Foundry Actor access; Points & Rewards identity is controlled by Primary User.
- Temporary Owner changes no longer reassign point accounts or change self-voting identity.
- Account-Wide accounts are grouped strictly by Primary User.
- Character-Based Actor balances remain attached to the Actor when Primary User changes.
- Changing Primary User never transfers point balances.
- Session voting eligibility and self-vote blocking now use Primary User instead of current Actor Owners.
- Voting requires every Actor in the active voting folder to have a valid Primary User.
- Account-Wide batch awards deduplicate recipients by Primary User account.
- README is now maintained as the current module capability overview; version-by-version history remains in this CHANGELOG.

## 0.0.2

World-storage and account-recovery architecture patch.

### Changed

- Point balances and ledgers are now authoritative in hidden World-scoped module data instead of Actor/User point flags.
- User accounts and Actor subaccounts now have persistent Points & Rewards IDs; Foundry User/Actor IDs are treated as recoverable links.
- Account-Wide and Character-Based method conversion now operates on World-stored accounts and preserves a migration snapshot archive.
- D&D5e sheet Points access remains icon-only, using the module's `fa-award` icon.

### Added

- One-time migration of v0.0.1 Actor/User point flags into World storage without deleting the legacy flags.
- World-data revisioning, write-time stale-revision protection, SHA-256 integrity fingerprints, post-write verification, and a rotating previous-state backup.
- Runtime orphan detection for missing Actors or Users while retaining last-known names and linked IDs.
- Discreet GM Transfer tab using the `fa-right-left` icon with a 30% / 30% / 30% / 10% manager-tab layout.
- Full-balance transfers between active or orphaned accounts in the currently selected point method.
- Linked transfer ledger entries on source and destination using one Transfer ID.
- Automatic cleanup of zeroed orphan sources after a successful full-balance transfer, retaining a minimal audit tombstone.

## 0.0.1

Initial development baseline.

### Added

- System-agnostic Actor/User point accounts and ledgers.
- Account-Wide and Character-Based point methods with migration.
- Actor-folder participant filtering.
- Configurable 2–8 category session voting grid.
- Self-vote policy and GM tie-breaking.
- Automatic voting point awards.
- GM batch Give Points workflow with presets and Custom awards.
- Preconfigured one-at-a-time benefit redemption with Chat announcements.
- Optional negative balances and debt warnings.
- Player balance / last-10 ledger UI.
- D&D5e Points sheet tab plus generic sheet fallback.
- Actor Directory GM Manager button.
- Hammer-PvP suite visual conventions.
- Buy Me a Coffee support menu.
