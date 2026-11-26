"use client";

import { Ask } from "@/components/ask";
import { STARTERS } from "@/components/ask-panel";

export function WidgetChat({ widgetKey, name, greeting }: { widgetKey: string; name: string; greeting: string }) {
  return (
    <div style={{ height: "100dvh", display: "flex" }}>
      <Ask
        variant="widget"
        title={name}
        subtitle={greeting}
        starters={STARTERS.tenant.slice(0, 3)}
        placeholder="Ask about rent, repairs, pets or parking"
        widgetKey={widgetKey}
        onClose={() => window.parent.postMessage("larkspur-widget:close", "*")}
      />
    </div>
  );
}
