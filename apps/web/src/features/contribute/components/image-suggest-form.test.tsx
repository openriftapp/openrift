// @vitest-environment jsdom
import type {
  CardSubmissionSummaryResponse,
  MissingImagePrinting,
} from "@openrift/shared/contracts/card-submissions";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-router", () => ({
  Link: ({
    to,
    params,
    children,
    className,
  }: {
    to: string;
    params?: Record<string, string>;
    children: ReactNode;
    className?: string;
  }) => {
    let path = to;
    if (params) {
      for (const [key, value] of Object.entries(params)) {
        path = path.replace(`$${key}`, value);
      }
    }
    return (
      <a href={path} className={className}>
        {children}
      </a>
    );
  },
}));

const submitState = vi.hoisted(() => ({
  mutate: vi.fn(),
  isPending: false,
  isSuccess: false,
  isError: false,
  error: null as Error | null,
}));

vi.mock("@/features/contribute/hooks/use-card-submission", () => ({
  useSubmitCard: () => submitState,
}));

const missingImages = vi.hoisted(() => ({ items: [] as MissingImagePrinting[] }));

const summaryState = vi.hoisted(() => ({
  data: undefined as CardSubmissionSummaryResponse | undefined,
}));

vi.mock("@/features/contribute/hooks/use-card-submission-summary", () => ({
  useCardSubmissionSummary: () => ({ data: summaryState.data }),
}));

vi.mock("@/features/contribute/hooks/use-missing-images", () => ({
  useMyMissingImages: () => ({ data: { items: missingImages.items } }),
}));

import { ImageSuggestForm } from "@/features/contribute/components/image-suggest-form";
import { initKeys } from "@/lib/query-keys";
import { makeSubmissionSummary, stubMissingImagePrinting, stubPrinting } from "@/test/factories";
import { MISSING_IMAGE_ENUMS, stubInitResponse } from "@/test/init-fixtures";

const UPLOADED_URL = "/media/submissions/11111111-2222-3333-4444-555555555555.jpg";
const UPLOADED = { url: UPLOADED_URL, width: 600, height: 840 };
const WHOLE_PHOTO = [
  { x: 0, y: 0 },
  { x: 600, y: 0 },
  { x: 600, y: 840 },
  { x: 0, y: 840 },
];

const printing = stubPrinting({
  printingId: "printing-1",
  publicCode: "OGN-066/298",
  finish: "normal",
  language: "EN",
  images: [],
  card: { slug: "ahri-alluring", name: "Ahri, Alluring" },
});

const CURRENT_IMAGE_ID = "019d6c25-b081-74b3-a901-64da4ae01dab";
const imagedPrinting = { ...printing, images: [{ imageId: CURRENT_IMAGE_ID }] };

function renderForm(target = printing) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(initKeys.all, stubInitResponse(MISSING_IMAGE_ENUMS));
  return render(
    <QueryClientProvider client={client}>
      <ImageSuggestForm card={target.card} printing={target} setSlug="ogn" setName="Origins" />
    </QueryClientProvider>,
  );
}

function photo() {
  return new File(["bytes"], "card.jpg", { type: "image/jpeg" });
}

function respondWith(status: number, body: unknown) {
  return vi.fn().mockResolvedValue(Response.json(body, { status }));
}

beforeEach(() => {
  submitState.mutate.mockClear();
  submitState.isSuccess = false;
  missingImages.items = [];
  summaryState.data = undefined;
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("ImageSuggestForm", () => {
  it("uploads a chosen photo as multipart and opens it for cropping", async () => {
    const user = userEvent.setup();
    const fetchMock = respondWith(200, UPLOADED);
    vi.stubGlobal("fetch", fetchMock);
    renderForm();

    await user.upload(screen.getByLabelText("Choose a photo"), photo());

    expect(await screen.findByRole("img", { name: "Image to straighten" })).toHaveAttribute(
      "src",
      UPLOADED_URL,
    );
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toContain("/api/v1/card-submissions/images");
    expect((init.body as FormData).get("file")).toBeInstanceOf(File);
  });

  it("submits the uploaded photo as the printing's image", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", respondWith(200, UPLOADED));
    renderForm();

    await user.upload(screen.getByLabelText("Choose a photo"), photo());
    await screen.findByRole("img", { name: "Image to straighten" });
    await user.click(screen.getByRole("button", { name: /Submit image suggestion/u }));

    expect(submitState.mutate).toHaveBeenCalledTimes(1);
    const [sent] = submitState.mutate.mock.calls[0]![0].printings;
    expect(sent.printing_id).toBe("printing-1");
    expect(sent.sides[0].image_url).toBe(UPLOADED_URL);
    expect(sent.sides[0].image_edit).toEqual({ quad: WHOLE_PHOTO, rotation: 0 });
  });

  it("sends the turn the contributor picked with the photo", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", respondWith(200, UPLOADED));
    renderForm();

    await user.upload(screen.getByLabelText("Choose a photo"), photo());
    await user.click(await screen.findByRole("button", { name: "Rotate right" }));
    await user.click(screen.getByRole("button", { name: /Submit image suggestion/u }));

    expect(submitState.mutate.mock.calls[0]![0].printings[0].sides[0].image_edit).toEqual({
      quad: WHOLE_PHOTO,
      rotation: 90,
    });
  });

  it("puts the photo back as uploaded on reset", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", respondWith(200, UPLOADED));
    renderForm();

    await user.upload(screen.getByLabelText("Choose a photo"), photo());
    await user.click(await screen.findByRole("button", { name: "Rotate left" }));
    await user.click(screen.getByRole("button", { name: "Reset" }));
    await user.click(screen.getByRole("button", { name: /Submit image suggestion/u }));

    expect(submitState.mutate.mock.calls[0]![0].printings[0].sides[0].image_edit).toEqual({
      quad: WHOLE_PHOTO,
      rotation: 0,
    });
  });

  it("explains the photo limit and turns the photo picker off once it is used up", () => {
    summaryState.data = makeSubmissionSummary({
      photos: {
        used: 50,
        limit: 50,
        freesAt: "2099-01-01T00:00:00.000Z",
        bytesUsed: 0,
        bytesLimit: 200 * 1024 * 1024,
      },
    });
    renderForm();

    expect(screen.getByText("You have reached today's photo limit")).toBeInTheDocument();
    expect(screen.getByLabelText("Choose a photo")).toBeDisabled();
    expect(screen.getByRole("button", { name: /Submit image suggestion/u })).toBeEnabled();
  });

  it("turns submitting off once the submission limit is used up", () => {
    summaryState.data = makeSubmissionSummary({
      submissions: { used: 50, limit: 50, freesAt: "2099-01-01T00:00:00.000Z" },
    });
    renderForm();

    expect(screen.getByRole("button", { name: /Submit image suggestion/u })).toBeDisabled();
    expect(screen.getByLabelText("Choose a photo")).toBeDisabled();
    expect(screen.queryByText("You have reached today's photo limit")).not.toBeInTheDocument();
  });

  it("explains a rejected upload in the contributor's words", async () => {
    const user = userEvent.setup();
    vi.stubGlobal("fetch", respondWith(413, {}));
    renderForm();

    await user.upload(screen.getByLabelText("Choose a photo"), photo());

    expect(await screen.findByText(/larger than 20 MB/u)).toBeInTheDocument();
  });

  it("submits a pasted link when no photo was uploaded", async () => {
    const user = userEvent.setup();
    renderForm();

    await user.type(
      screen.getByLabelText("Or paste a link to an image"),
      "https://example.test/card.png",
    );
    await user.click(screen.getByRole("button", { name: /Submit image suggestion/u }));

    expect(submitState.mutate.mock.calls[0]![0].printings[0].sides[0].image_url).toBe(
      "https://example.test/card.png",
    );
  });

  it("refuses a submission with neither a photo nor a link", async () => {
    const user = userEvent.setup();
    renderForm();

    await user.click(screen.getByRole("button", { name: /Submit image suggestion/u }));

    expect(screen.getByText("Add a photo or paste a link to an image.")).toBeInTheDocument();
    expect(submitState.mutate).not.toHaveBeenCalled();
  });

  it("clears the missing-image error once a link is typed", async () => {
    const user = userEvent.setup();
    renderForm();

    await user.click(screen.getByRole("button", { name: /Submit image suggestion/u }));
    await user.type(
      screen.getByLabelText("Or paste a link to an image"),
      "https://example.test/card.png",
    );

    expect(screen.queryByText("Add a photo or paste a link to an image.")).not.toBeInTheDocument();
  });

  it("lists the cards still missing an image once the suggestion is in", () => {
    submitState.isSuccess = true;
    missingImages.items = [
      stubMissingImagePrinting(2, { cardSlug: "yasuo-windchaser", cardName: "Yasuo, Windchaser" }),
      stubMissingImagePrinting(3),
    ];
    renderForm();

    expect(screen.getByRole("link", { name: /Yasuo, Windchaser/u })).toHaveAttribute(
      "href",
      "/contribute/card/yasuo-windchaser/printing/printing-2/image",
    );
  });

  it("drops the printing just submitted from the list", () => {
    submitState.isSuccess = true;
    missingImages.items = [
      stubMissingImagePrinting(1, { cardSlug: "ahri-alluring", cardName: "Ahri, Alluring" }),
      stubMissingImagePrinting(2, { cardName: "Yasuo, Windchaser" }),
    ];
    renderForm();

    expect(screen.queryByText("Ahri, Alluring")).not.toBeInTheDocument();
    expect(screen.getByText("Yasuo, Windchaser")).toBeInTheDocument();
  });

  it("says the run is over when nothing is left", () => {
    submitState.isSuccess = true;
    renderForm();

    expect(screen.getByText("All your cards have images now. Thanks!")).toBeInTheDocument();
  });

  describe("for a printing that already has an image", () => {
    it("shows the current image", () => {
      renderForm(imagedPrinting);

      expect(screen.getByText("Current image")).toBeInTheDocument();
      expect(screen.getByRole("img", { name: "Ahri, Alluring" }).getAttribute("src")).toContain(
        CURRENT_IMAGE_ID,
      );
    });

    it("sends what is wrong with the current image as the note", async () => {
      const user = userEvent.setup();
      renderForm(imagedPrinting);

      await user.type(
        screen.getByLabelText("Or paste a link to an image"),
        "https://example.test/card.png",
      );
      await user.type(screen.getByLabelText(/What's wrong with the current image/u), "Colors off");
      await user.click(screen.getByRole("button", { name: /Submit image suggestion/u }));

      expect(submitState.mutate.mock.calls[0]![0].submissionNote).toBe("Colors off");
    });

    it("does not offer the missing-images run after submitting", () => {
      submitState.isSuccess = true;
      missingImages.items = [stubMissingImagePrinting(2, { cardName: "Yasuo, Windchaser" })];
      renderForm(imagedPrinting);

      expect(screen.queryByText("Yasuo, Windchaser")).not.toBeInTheDocument();
    });
  });

  it("asks for no note when the printing has no image", () => {
    renderForm();

    expect(screen.queryByLabelText(/What's wrong with the current image/u)).not.toBeInTheDocument();
  });
});
