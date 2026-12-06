// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("@/features/contribute/hooks/use-card-submission-summary", () => ({
  useCardSubmissionSummary: () => ({ data: undefined }),
}));

import { PhotoField } from "@/features/contribute/components/photo-field";
import { EMPTY_PHOTO_DRAFT } from "@/features/contribute/lib/submission-image-edit";

const UPLOADED = { url: "/media/submissions/photo.jpg", width: 600, height: 840 };

afterEach(() => {
  vi.unstubAllGlobals();
});

it("keeps a photo that finishes uploading after the field is gone", async () => {
  const user = userEvent.setup();
  let respond: (response: Response) => void = () => {};
  vi.stubGlobal(
    "fetch",
    vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          respond = resolve;
        }),
    ),
  );
  const onChange = vi.fn();
  const client = new QueryClient();
  const { unmount } = render(
    <QueryClientProvider client={client}>
      <PhotoField draft={EMPTY_PHOTO_DRAFT} onChange={onChange} />
    </QueryClientProvider>,
  );

  await user.upload(
    screen.getByLabelText("Choose a photo"),
    new File(["bytes"], "card.jpg", { type: "image/jpeg" }),
  );
  unmount();
  respond(Response.json(UPLOADED));

  await vi.waitFor(() => {
    expect(onChange).toHaveBeenCalledWith(expect.objectContaining({ upload: UPLOADED }));
  });
});
