import { ImageZoom } from "@/features/admin/components/candidate-cell-display";
import { PrintingImageBox } from "@/features/admin/components/printing-image-box";

export function ZoomableImage({
  url,
  alt,
  className,
  landscape,
}: {
  url: string | null;
  alt: string;
  className?: string;
  landscape: boolean;
}) {
  const box = <PrintingImageBox url={url} alt={alt} className={className} landscape={landscape} />;
  return url === null ? (
    box
  ) : (
    <ImageZoom url={url} alt={alt} className="flex">
      {box}
    </ImageZoom>
  );
}
