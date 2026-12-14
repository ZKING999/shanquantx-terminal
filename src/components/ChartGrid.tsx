import { useWorkspace, visiblePanes } from "../store/workspace";
import { ChartPane } from "./ChartPane";

export function ChartGrid() {
  const layout = useWorkspace((s) => s.layout);
  const panes = useWorkspace((s) => s.panes);
  const shown = visiblePanes({ layout, panes });
  return (
    <div className={`chart-grid layout-${layout}`}>
      {shown.map((p) => (
        <ChartPane key={p.id} pane={p} multi={shown.length > 1} />
      ))}
    </div>
  );
}
