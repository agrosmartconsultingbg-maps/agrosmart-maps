declare module "shpjs" {
  const shp: (data: ArrayBuffer | string) => Promise<unknown>;
  export default shp;
}
