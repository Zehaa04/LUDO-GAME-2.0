import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import NotFoundPage from "./NotFoundPage";

const mockNavigate = vi.fn();

vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>(
    "react-router-dom"
  );
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

describe("NotFoundPage", () => {
  beforeEach(() => {
    mockNavigate.mockClear();
  });

  it("renders a stable 404 message and navigates to supported recovery routes", () => {
    render(<NotFoundPage />);

    expect(screen.getByText("404")).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: "Page not found" })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Back to Lobby" }));
    expect(mockNavigate).toHaveBeenCalledWith("/lobby");

    fireEvent.click(screen.getByRole("button", { name: "Login" }));
    expect(mockNavigate).toHaveBeenCalledWith("/");
  });
});
