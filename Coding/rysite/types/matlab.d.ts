// MATLAB scripts are imported as their source text (next.config.mjs has an
// asset/source rule for .m), so a page can show the exact file it links to.
declare module '*.m' {
  const source: string;
  export default source;
}
