import type { Worker } from "@playwright/test";
import type { ServicesCard, ServicesListing } from "../../src/shared/services";

export async function mockServiceCard(
  worker: Worker,
  card: ServicesCard,
  listings: ServicesListing[] = [],
) {
  return mockServiceCards(worker, [{ card, listings }]);
}

export async function mockServiceCards(
  worker: Worker,
  cards: { card: ServicesCard; listings?: ServicesListing[] }[],
  stale = false,
) {
  return worker.evaluateHandle(
    ({ cards, stale }) => {
      const listener: Parameters<typeof chrome.runtime.onMessage.addListener>[0] = (
        message,
        _sender,
        reply,
      ) => {
        if (message.op !== "servicesRead") return;
        const matches = cards.filter(({ card }) => message.ids.includes(card.id));
        if (!matches.length) return;
        reply({
          requestId: message.requestId,
          ok: true,
          data: Object.fromEntries(
            matches.map(({ card, listings }) => [
              card.id,
              {
                card,
                until: Date.now() + 300_000,
                stale,
                ...(message.includeMyListings && {
                  listings: listings ?? [],
                  listingsAsOf: Date.now(),
                  listingsUntil: Date.now() + 300_000,
                }),
              },
            ]),
          ),
        });
      };
      chrome.runtime.onMessage.addListener(listener);
      return () => chrome.runtime.onMessage.removeListener(listener);
    },
    { cards, stale },
  );
}
