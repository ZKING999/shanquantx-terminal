import type { ChartController } from "./ChartController";

const controllers = new Map<string, ChartController>();

export const registerController = (paneId: string, c: ChartController): void => void controllers.set(paneId, c);
export const unregisterController = (paneId: string, c: ChartController): void => {
  if (controllers.get(paneId) === c) controllers.delete(paneId);
};
export const getController = (paneId: string): ChartController | undefined => controllers.get(paneId);
