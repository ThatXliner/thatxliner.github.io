import type { WorldModule } from "./contract";
import { build as buildBig } from "./code/big";
import { build as buildDream } from "./code/dream";
import { build as buildLiteral } from "./code/literal";

export const literal: WorldModule = { name: "code-literal", build: buildLiteral };
export const dream: WorldModule = { name: "code-dream", build: buildDream };
export const big: WorldModule = { name: "code-big", build: buildBig };
