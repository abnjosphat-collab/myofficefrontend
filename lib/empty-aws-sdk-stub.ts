// Stub for '@aws-sdk/client-s3', aliased in next.config.ts. unzipper>=0.12.5 (pulled in by
// exceljs) lazily requires the AWS SDK inside its S3 source helper, which MyOffice never calls
// (workbooks are created and downloaded in the browser). Turbopack still tries to resolve the
// static require string, so the alias points it at this empty module instead of bundling the SDK.
export {};
