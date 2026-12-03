import { imageSrcSet, imageUrl } from "@openrift/shared/image-url";

import { ImgWithFallback } from "@/components/ui/img-with-fallback";
import { LANDSCAPE_ROTATION_STYLE } from "@/lib/images";

/** Shaped like `CardThumbnail`'s image: the server-rendered cells must not shift when the live grid takes over. */
export function StaticCardArt({
  imageId,
  rotated,
  name,
  sizes,
  fetchPriority,
}: {
  imageId: string | null;
  rotated: boolean;
  name: string;
  sizes: string;
  fetchPriority?: "high";
}) {
  const placeholder = (
    <div role="img" aria-label={name} className="aspect-card bg-muted w-full rounded-lg" />
  );
  if (imageId === null) {
    return placeholder;
  }
  const src = imageUrl(imageId, "400w");
  const srcSet = imageSrcSet(imageId);
  if (!rotated) {
    return (
      <ImgWithFallback
        fallback={placeholder}
        src={src}
        srcSet={srcSet}
        sizes={sizes}
        width={400}
        height={558}
        alt={name}
        fetchPriority={fetchPriority}
        className="aspect-card w-full rounded-lg object-cover"
      />
    );
  }
  // The aspect-card spacer gives the box a definite height so the rotated
  // overlay's top: 50% resolves in Firefox (see card-thumbnail.tsx).
  return (
    <div className="relative w-full overflow-hidden rounded-lg">
      <div className="aspect-card" />
      <div className="absolute top-1/2 left-1/2 overflow-hidden" style={LANDSCAPE_ROTATION_STYLE}>
        <ImgWithFallback
          fallback={null}
          src={src}
          srcSet={srcSet}
          sizes={sizes}
          width={880}
          height={630}
          alt={name}
          fetchPriority={fetchPriority}
          className="size-full object-cover"
        />
      </div>
    </div>
  );
}
