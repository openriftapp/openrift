import type { Hono } from "hono";

import { perUserHourlyLimit } from "../../../middleware/user-rate-limit.js";
import type { Variables } from "../../../types.js";

export const BOARD_STATE_CREATES_PER_HOUR = 30;
export const BOARD_STATE_SHARES_PER_HOUR = 20;

export function mountBoardStatesRateLimit(app: Hono<{ Variables: Variables }>): void {
  app.use(
    "/api/v1/board-states",
    perUserHourlyLimit(
      BOARD_STATE_CREATES_PER_HOUR,
      `You can create up to ${BOARD_STATE_CREATES_PER_HOUR} board states per hour. Please try again later.`,
    ),
  );
  app.use(
    "/api/v1/board-states/:id/share",
    perUserHourlyLimit(
      BOARD_STATE_SHARES_PER_HOUR,
      `You can create up to ${BOARD_STATE_SHARES_PER_HOUR} share links per hour. Please try again later.`,
    ),
  );
}
