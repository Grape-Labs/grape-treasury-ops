export const ACCOUNT_TYPES = Object.freeze({
  W: "Wallet",
  T: "Token",
  S: "Stake",
  "W-LP": "Wallet-Liquidity Pool",
});

export const NFT_VAULT_ADDRESS = "e6Tw228L7G6sHZmSsGq5jkTXPwm8KNuNBvsQrJvN61t";
export const STAKE_ACCOUNT_4 = Object.freeze({
  label: "Stake Acct #4",
  address: "2NDgERFpY4bnDRuvkukWkwtEzsBR4jq1UxhRv89iSuFM",
  accountType: "S",
});

export const DEFAULT_ACCOUNTS = Object.freeze(
  [
    {
      label: "Hot Wallet",
      address: "GrapevviL94JZRiZwn2LjpWtmDacXU8QhAJvzpUMMFdL",
      accountType: "W",
    },
    {
      label: "Squads: Agility Pool",
      address: "2JCmvyThwpGUhwhbzqGe5qSC5ey5koPESMfJDEQVxy24",
      accountType: "W",
    },
    {
      label: "DAO USDC Reserves",
      address: "CTAEFZWNCgMLxQEgQGUzxCmbewFx5m4fno5uKX14yHnT",
      accountType: "T",
    },
    {
      label: "DAO GRAPE Reserves",
      address: "9eYJBViDGBXcf61WQfUDdwxtKyVjjLxyKtEhKs35SPnU",
      accountType: "T",
    },
    {
      label: "Staking & Liquid SOL",
      address: "B7bKkCv9wt2ps1ZSC5w3u2V98bKtH8JaersqAcBWb1kn",
      accountType: "W",
    },
    {
      label: "Stake Acct #1",
      address: "EhvT3hX9danRYjqDBUfJGDhfWxuWGfag2ei9s8ZqZfVY",
      accountType: "S",
    },
    {
      label: "Stake Acct #2",
      address: "2m51Qrn48vHSJQ15eTN1uf5f5gCXp1LGYzbXhgjLkvdQ",
      accountType: "S",
    },
    {
      label: "Stake Acct #3",
      address: "FaqbpZpAHbrS5SSUNTTge1QTYVxmxVJ8hHxdqcKSKLjg",
      accountType: "S",
    },
    STAKE_ACCOUNT_4,
    {
      label: "GRIP & GUBA Pools",
      address: "6jEQpEnoSRPP8A2w6DWDQDpqrQTJvG4HinaugiBGtQKD",
      accountType: "W",
    },
    {
      label: "Inflows & Donations",
      address: "HNT72fiRxX1QoqfWvKUd7a2vCeiJdPfcFdHfyqc7YwvL",
      accountType: "W",
    },
    {
      label: "Polling Wallet",
      address: "AWaMVkukciGYPEpJbnmSXPJzVxuuMFz1gWYBkznJ2qbq",
      accountType: "W",
    },
    {
      label: "Legacy Wallet",
      address: "7qzjXQqT6jxEFTfbTLvQv6vrsYDJUPvk9XVsk7yxKncD",
      accountType: "T",
    },
    {
      label: "Protocol Owned Liquidity",
      address: "2dAXXMt2DQCcXoHg8p9cAi7ce1sBKrhQ9yzWH6pusW84",
      accountType: "W-LP",
    },
    { label: "NFT Vault", address: NFT_VAULT_ADDRESS, accountType: "W" },
    {
      label: "Grape Rewards Drawing",
      address: "GrapeoN87YKM4FmG6n9D1JXPpgssxJgkwvkkTzYh7QuZ",
      accountType: "W",
    },
  ].map((value) => Object.freeze(value)),
);

export const ASSETS = Object.freeze(
  [
    { symbol: "SOL", name: "Solana", mint: null, digits: 4 },
    {
      symbol: "GRAPE",
      name: "Grape",
      mint: "8upjSpvjcdpuzhfR1zriwg5NXkwDruejqNE9WNbPRtyA",
      digits: 2,
    },
    {
      symbol: "USDC",
      name: "USD Coin",
      mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
      digits: 2,
    },
    {
      symbol: "WSOL",
      name: "Wrapped SOL",
      mint: "So11111111111111111111111111111111111111112",
      digits: 4,
    },
    {
      symbol: "mSOL",
      name: "Marinade Staked SOL",
      mint: "mSoLzYCxHdYgdzU16g5QSh3i5K3z3KZK7ytfqcJm7So",
      digits: 4,
    },
    {
      symbol: "MET",
      name: "Meteora",
      mint: "METvsvVRapdj9cFLzq4Tr43xK4tAjQfwX76z3n6mWQL",
      digits: 4,
    },
    {
      symbol: "RAY",
      name: "Raydium",
      mint: "4k3Dyjzvzp8eMZWUXbBCjEvwSkkk59S5iCNLY3QrkX6R",
      digits: 4,
    },
    {
      symbol: "PUMP",
      name: "Pump",
      mint: "pumpCmXqMfrsAkQ5r49WcJnRayYRqmXz6ae8H7H9Dfn",
      digits: 2,
    },
    {
      symbol: "JUP",
      name: "Jupiter",
      mint: "JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN",
      digits: 4,
    },
    {
      symbol: "USELESS",
      name: "Useless Coin",
      mint: "Dz9mQ9NzkBcCsuGPFJ3r1bS4wgqKMHBPiVuniW8Mbonk",
      digits: 2,
    },
    {
      symbol: "LFNTY",
      name: "Lifinity",
      mint: "LFNTYraetVioAPnGJht4yNg2aUZFXR776cMeN9VMjXp",
      digits: 2,
    },
    {
      symbol: "BONK",
      mint: "DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263",
      digits: 0,
    },
    {
      symbol: "PEEP",
      mint: "n54ZwXEcLnc3o7zK48nhrLV4KTU5wWD4iq7Gvdt5tik",
      digits: 2,
    },
    {
      symbol: "SKR",
      name: "Seeker",
      mint: "SKRbvo6Gf7GondiT3BbTfuRDPqLWei4j2Qy2NPGZhW3",
      digits: 4,
      otherToken: true,
    },
    {
      symbol: "MON",
      name: "Monad",
      mint: "CrAr4RRJMBVwRsZtT62pEhfA9H5utymC2mVx8e7FreP2",
      digits: 4,
      otherToken: true,
    },
    {
      symbol: "SNS",
      name: "Solana Name Service",
      mint: "SNS8DJbHc34nKySHVhLGMUUE72ho6igvJaxtq9T3cX3",
      digits: 0,
      otherToken: true,
    },
    {
      symbol: "USDY",
      name: "US Dollar Yield",
      mint: "A1KLoBrKBde8Ty9qtNQUtq3C2ortoC3u7twggz7sEto6",
      digits: 2,
      otherToken: true,
    },
    {
      symbol: "jIUSDC",
      mint: "9BEcn9aPEmhSPbPQeFGjidRiEKki46fVQDyPpSQXPA2D",
      digits: 2,
      otherToken: true,
    },
  ].map((value) => Object.freeze(value)),
);

export const ASSET_COLUMNS = Object.freeze(
  ASSETS.filter(({ otherToken }) => !otherToken),
);
export const TABLE_ASSETS = ASSET_COLUMNS;
export const ASSET_BY_MINT = new Map(
  ASSETS.filter(({ mint }) => mint).map((asset) => [asset.mint, asset]),
);
export const MINTS = Object.freeze(
  Object.fromEntries(ASSETS.map(({ symbol, mint }) => [symbol, mint])),
);
export const LP_ADDRESS = DEFAULT_ACCOUNTS.find(
  ({ accountType }) => accountType === "W-LP",
).address;
export const GRAPE_USDC_POOL = Object.freeze({
  lpMint: "A8ZYmnZ1vwxUa4wpJVUaJgegsuTEz5TKy5CiJXffvmpt",
  poolId: "vVXfY15WdPsCmLvbiP4hWWECPFeAvPTuPNq3Q4BXfhy",
  programId: "675kPX9MHTjS2zt1qfr1NYHuzeLXfQM9H24wFSUt1Mp8",
  positionOwner: "4FkynhFiF6s2f4v2FXFWbenuBeWrwtnQcNrjekqo6s3C",
  poolAuthority: "5Q544fKrFoe6tsEbD7S8EmxGTJYAKtTVhAW5Q5pge4j1",
  grapeVault: "BKqBnj1TLpW4UEBbZn6aVoPLLBHDB6NTEL5nFNRqX7e7",
  usdcVault: "AN7XxHrrcFL7629WySWVA2Tq9inczxkbE6YqgZ31rDnG",
});
export const SYSTEM_PROGRAM = "11111111111111111111111111111111";
export const STAKE_PROGRAM = "Stake11111111111111111111111111111111111111";
export const GOVERNANCE_PROGRAM =
  "GovER5Lthms3bLBqWub97yVrMmEogzX7xNjdXpPPCVZw";
export const TOKEN_PROGRAMS = Object.freeze([
  "TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA",
  "TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb",
]);

export const HELIUS_RPC = "https://mainnet.helius-rpc.com/";
export const BACKUP_RPC = "https://api.mainnet.solana.com/";
export const RPC_BATCH_LIMIT = 100;
export const NFT_ASSET_BATCH_LIMIT = 1000;
export const MIN_PRICED_VALUE_USDC = 0.01;
export const UNPRICED_RULE =
  "For each account, the app multiplies each token’s quantity by its price per token. " +
  "A holding counts toward the priced total if it has a usable price and its total value is at least " +
  MIN_PRICED_VALUE_USDC.toFixed(2) +
  " USDC. Holdings below the cutoff or without a usable price stay visible as Unpriced.";

export function accountTypeCode(value) {
  if (typeof value !== "string") return null;
  if (Object.hasOwn(ACCOUNT_TYPES, value)) return value;
  return (
    Object.keys(ACCOUNT_TYPES).find((code) => ACCOUNT_TYPES[code] === value) ??
    null
  );
}
