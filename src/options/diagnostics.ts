import { el, button } from "../content/ui";
import type { Counts } from "../shared/diagnostics";
export function diagnostics() {
  const panel = el("details"),
    output = el("table");
  panel.className = "performance-diagnostics";
  const refresh = async (reset = false) => {
    const [counts, { data }] = await Promise.all([
      chrome.runtime.sendMessage({ op: "performanceReport", reset }) as Promise<Counts>,
      chrome.runtime.sendMessage({
        op: "servicesBatchUsage",
        requestId: crypto.randomUUID(),
        reset,
      }),
    ]);
    output.replaceChildren();
    function line(label: string, value: string) {
      const row = output.insertRow();
      row.insertCell().textContent = label;
      row.insertCell().textContent = value;
    }
    if (data) {
      line("Services card batches", String(data.requests));
      line("Cards per batch", data.requests ? (data.cards / data.requests).toFixed(1) : "—");
      line("Prefetched cards later requested", data.used + " of " + data.filled);
    }
    for (const [label, { count, total }] of Object.entries(counts).sort(([a], [b]) =>
      a.localeCompare(b),
    )) {
      line(
        label,
        label.endsWith(" ms")
          ? Math.round(total / count) + " ms average (" + count + ")"
          : label === "Concurrent reads"
            ? (total / count).toFixed(2) + " average"
            : count.toLocaleString(),
      );
    }
  };
  panel.append(
    el("summary", "", "Performance diagnostics"),
    el(
      "p",
      "sub",
      "Visible prices are sampled across open game tabs. Other counts and averages cover this worker session since the last reset. No telemetry is sent.",
    ),
    output,
    button("Refresh counters", () => void refresh()),
    button("Reset counters", () => void refresh(true)),
  );
  panel.ontoggle = () => {
    if (panel.open) void refresh();
  };
  return panel;
}
