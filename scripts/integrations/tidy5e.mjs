import { MODULE_ID } from "../constants.mjs";
import { htmlEscape } from "../utils.mjs";

const TIDY_MODULE_ID = "tidy5e-sheet";

export function isTidySheet(app) {
  return Boolean(app?.options?.classes?.includes?.(TIDY_MODULE_ID));
}

/**
 * Optional Tidy 5e Sheets support through its public API. Tidy owns the tab, so its
 * selection, ordering and re-rendering work like any native Tidy tab. The hook never
 * fires when Tidy is not active.
 */
export function registerTidy5eIntegration({ shouldShowPoints, pointsPanelContent, bindPointsPanel }) {
  const actorOf = context => context?.actor ?? context?.document ?? null;
  Hooks.once(`${TIDY_MODULE_ID}.ready`, api => {
    try {
      api.registerCharacterTab(new api.models.HtmlTab({
        title: "Points & Rewards",
        iconClass: "fa-solid fa-award",
        tabId: `${MODULE_ID}-points`,
        // The shared class and actor id let live balance updates reach this panel too.
        html: context => {
          const actor = actorOf(context);
          return `<section class="pr-sheet-points-panel pr-tidy-points-panel" data-actor-id="${htmlEscape(actor.id)}">${pointsPanelContent(actor)}</section>`;
        },
        enabled: context => shouldShowPoints(actorOf(context)),
        onRender: ({ app, tabContentsElement }) => {
          const panel = tabContentsElement?.querySelector(".pr-tidy-points-panel");
          const actor = app?.actor ?? app?.document;
          // Tidy may call this again without replacing the markup.
          if (!panel || !actor || panel.dataset.prBound) return;
          panel.dataset.prBound = "true";
          bindPointsPanel(panel, actor);
        }
      }));
    } catch (error) {
      console.error(`${MODULE_ID} | The Tidy 5e Sheets Points tab could not be registered.`, error);
    }
  });
}
