export type Block = {
  name: string;
  areaDka: number;
};

export type FieldCollection = {
  geojson: GeoJSON.FeatureCollection;
  blocks: Block[];
};
