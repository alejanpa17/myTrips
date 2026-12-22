export type Panel =
  | ""
  | "Settings"
  | "Map credits"
  | "Projects"
  | "Export video"
  | "Export complete";
export type OpenPanel = (key: Panel) => void;
