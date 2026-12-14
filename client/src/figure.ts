/** A question's drawing (SVG text from a built-in question bank) as a picture source. An <img> never runs anything inside the SVG. */
export const figureSrc = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
