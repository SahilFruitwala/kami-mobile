/* Ported verbatim from the web app (../kami, e4e36c2): keep in sync; do not fork the maths. */
/** Goal colours, by name; the hex values live in `src/styles/compass.css`. */
export const GOAL_COLORS = ["persimmon", "indigo", "bamboo", "ochre", "plum", "teal"] as const;
export type GoalColor = (typeof GOAL_COLORS)[number];
