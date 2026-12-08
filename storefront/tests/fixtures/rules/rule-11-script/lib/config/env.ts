const targetEnv = process.env.VERCEL_TARGET_ENV;
const magentoUrl = process.env.MAGENTO_GRAPHQL_URL;

export const env = { targetEnv, magentoUrl } as const;

const { VERCEL_TARGET_ENV } = process.env;
export const target = VERCEL_TARGET_ENV;
