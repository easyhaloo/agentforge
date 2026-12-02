import { DashboardIcon } from "@primer/octicons-react";
import { render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { Octicon } from "./Octicon";

it("preserves official SVG geometry and gives a labelled icon an accessible name", () => {
  const official = render(<DashboardIcon size={20} />).container;
  const paths = (svg: ParentNode) => Array.from(svg.querySelectorAll("path"), path => [
    path.getAttribute("d"), path.getAttribute("fill-rule"),
  ]);
  const { container } = render(<>
    <Octicon name="dashboard" size={20} label="Overview" />
    <Octicon name="chevron-down" />
  </>);
  const icon = screen.getByRole("img", { name: "Overview" });
  expect(icon.getAttribute("width")).toBe("20");
  expect(icon.getAttribute("viewBox")).toBe("0 0 16 16");
  expect(icon.getAttribute("focusable")).toBe("false");
  expect(icon.querySelector("title")?.textContent).toBe("Overview");
  expect(paths(icon)).toEqual(paths(official));
  expect(container.querySelector('[aria-hidden="true"]')?.getAttribute("viewBox")).toBe("0 0 12 12");
});
