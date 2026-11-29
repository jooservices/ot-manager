import "@testing-library/jest-dom/vitest";
import { cleanup, configure } from "@testing-library/react";
import { afterEach, beforeEach } from "vitest";

// A busy machine can make a screen take longer than the default second to settle.
configure({ asyncUtilTimeout: 15000 });
beforeEach(() => sessionStorage.setItem("ot-manager:gate", "yes")); // the question at the door is tested on its own
afterEach(() => {
  cleanup();
  localStorage.clear(); // what a screen remembers (page sizes, theme) must not leak into the next test
});
