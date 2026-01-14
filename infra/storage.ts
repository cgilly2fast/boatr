/// <reference path="../.sst/platform/config.d.ts" />

// S3 bucket for navigation graphs and map tiles
const bucket = new sst.aws.Bucket("ChartData", {
  // public: false by default
});

export const outputs = {
  chartDataBucket: bucket.name,
};
