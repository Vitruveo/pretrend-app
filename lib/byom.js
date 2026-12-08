// BYOM (Bring Your Own Market) purchase action for the Pretrend app.
//
// Self-contained, framework-neutral ESM module built on viem. Drop it into the app and call
// it from a client component (or wrap it in a wagmi hook). Payment is canonical USDT on BSC
// (18 decimals); the PromoSale contract charges $400 per market while the launch discount is on
// ($500 when off) and splits it on-chain as $30 buyback / $20 ops / rest to the treasury Safe, and the Vitruveo backend issues the included
// VIBE (50 per market) to the buyer from the ByomPurchased event.
//
//   import { getByomStatus, quoteByom, buyByom, toRef } from "./byom";
//   const status = await getByomStatus(publicClient);
//   const q = await quoteByom(publicClient, account, 1);
//   const { hash, purchaseId } = await buyByom({ publicClient, walletClient, account, markets: 1, ref: toRef(reservationId) });
//
// publicClient / walletClient must be on BSC (chain id 56).

import { formatUnits, keccak256, parseEventLogs, stringToHex, toBytes } from "viem";

export const BYOM_CHAIN_ID = 56;
export const PROMO_SALE_ADDRESS = "0xc5cC92E43100bD465bab7eEdAEd595bbC251E13A";
export const USDT_ADDRESS = "0x55d398326f99059fF775485246999027B3197955";
export const USDT_DECIMALS = 18;

export const PROMO_SALE_BYOM_ABI = [
  {
    type: "function", name: "quoteByom", stateMutability: "view",
    inputs: [{ name: "buyer", type: "address" }, { name: "markets", type: "uint256" }],
    outputs: [
      { name: "cost", type: "uint256" }, { name: "buyback", type: "uint256" }, { name: "opsAmount", type: "uint256" },
      { name: "treasuryAmount", type: "uint256" }, { name: "vibeUnits", type: "uint256" },
    ],
  },
  {
    type: "function", name: "buyByom", stateMutability: "nonpayable",
    inputs: [{ name: "markets", type: "uint256" }, { name: "ref", type: "bytes32" }], outputs: [],
  },
  { type: "function", name: "byomActive", stateMutability: "view", inputs: [], outputs: [{ type: "bool" }] },
  { type: "function", name: "byomRemaining", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "byomPriceCents", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "byomListPriceCents", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "byomDiscountOn", stateMutability: "view", inputs: [], outputs: [{ type: "bool" }] },
  { type: "function", name: "byomVibeUnits", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "byomSold", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "byomMaxMarkets", stateMutability: "view", inputs: [], outputs: [{ type: "uint256" }] },
  { type: "function", name: "byomBought", stateMutability: "view", inputs: [{ type: "address" }], outputs: [{ type: "uint256" }] },
  {
    type: "event", name: "ByomPurchased",
    inputs: [
      { name: "purchaseId", type: "uint256", indexed: true },
      { name: "buyer", type: "address", indexed: true },
      { name: "ref", type: "bytes32", indexed: true },
      { name: "markets", type: "uint256", indexed: false },
      { name: "cost", type: "uint256", indexed: false },
      { name: "buyback", type: "uint256", indexed: false },
      { name: "opsAmount", type: "uint256", indexed: false },
      { name: "treasuryAmount", type: "uint256", indexed: false },
      { name: "vibeUnits", type: "uint256", indexed: false },
    ],
  },
];

const ERC20_ABI = [
  { type: "function", name: "allowance", stateMutability: "view", inputs: [{ type: "address" }, { type: "address" }], outputs: [{ type: "uint256" }] },
  { type: "function", name: "approve", stateMutability: "nonpayable", inputs: [{ type: "address" }, { type: "uint256" }], outputs: [{ type: "bool" }] },
  { type: "function", name: "balanceOf", stateMutability: "view", inputs: [{ type: "address" }], outputs: [{ type: "uint256" }] },
];

/** Reference echoed in ByomPurchased. Short ids (<= 31 bytes) are stored readable; longer ones are hashed. */
export function toRef(id) {
  if (!id) return "0x" + "0".repeat(64);
  const s = String(id);
  return toBytes(s).length <= 31 ? stringToHex(s, { size: 32 }) : keccak256(toBytes(s));
}

const read = (client, functionName, args = []) =>
  client.readContract({ address: PROMO_SALE_ADDRESS, abi: PROMO_SALE_BYOM_ABI, functionName, args });

/** Sale state for rendering the offer (prices in USD, remaining = null when uncapped). */
export async function getByomStatus(publicClient, account) {
  const [active, priceCents, listPriceCents, discountOn, vibeUnits, sold, max, bought] = await Promise.all([
    read(publicClient, "byomActive"),
    read(publicClient, "byomPriceCents"),
    read(publicClient, "byomListPriceCents"),
    read(publicClient, "byomDiscountOn"),
    read(publicClient, "byomVibeUnits"),
    read(publicClient, "byomSold"),
    read(publicClient, "byomMaxMarkets"),
    account ? read(publicClient, "byomBought", [account]) : Promise.resolve(0n),
  ]);
  return {
    active,
    priceUsd: Number(priceCents) / 100, // price charged now
    listPriceUsd: Number(listPriceCents) / 100, // strike-through price while the discount is on
    discountOn,
    vibeUnitsPerMarket: Number(vibeUnits),
    sold: Number(sold),
    remaining: max === 0n ? null : Number(max - sold),
    bought: Number(bought),
  };
}

/** Exact on-chain quote for `buyer` (the contract's test account gets its flat $1 price). */
export async function quoteByom(publicClient, buyer, markets = 1) {
  const [cost, buyback, opsAmount, treasuryAmount, vibeUnits] = await read(publicClient, "quoteByom", [buyer, BigInt(markets)]);
  const usd = (v) => formatUnits(v, USDT_DECIMALS);
  return {
    costWei: cost,
    cost: usd(cost),
    split: { buyback: usd(buyback), ops: usd(opsAmount), treasury: usd(treasuryAmount) },
    vibeUnits: Number(vibeUnits),
  };
}

/**
 * Approve USDT if needed, buy, and wait for confirmation.
 * @param {{ publicClient: any, walletClient: any, account: `0x${string}`, markets?: number, ref?: `0x${string}`, onStatus?: (s: string) => void }} p
 * @returns {Promise<{ hash: `0x${string}`, purchaseId: bigint, cost: string, vibeUnits: number }>}
 */
export async function buyByom({ publicClient, walletClient, account, markets = 1, ref = toRef(), onStatus = () => {} }) {
  const chainId = await walletClient.getChainId();
  if (chainId !== BYOM_CHAIN_ID) throw new Error("Switch your wallet to BNB Smart Chain.");
  if (!(await read(publicClient, "byomActive"))) throw new Error("BYOM reservations are not open.");

  const { costWei } = await quoteByom(publicClient, account, markets);
  const balance = await publicClient.readContract({ address: USDT_ADDRESS, abi: ERC20_ABI, functionName: "balanceOf", args: [account] });
  if (balance < costWei) throw new Error(`Insufficient USDT: need ${formatUnits(costWei, USDT_DECIMALS)}.`);

  const allowance = await publicClient.readContract({ address: USDT_ADDRESS, abi: ERC20_ABI, functionName: "allowance", args: [account, PROMO_SALE_ADDRESS] });
  if (allowance < costWei) {
    onStatus("approving");
    const approveHash = await walletClient.writeContract({
      account, chain: walletClient.chain, address: USDT_ADDRESS, abi: ERC20_ABI, functionName: "approve", args: [PROMO_SALE_ADDRESS, costWei],
    });
    await publicClient.waitForTransactionReceipt({ hash: approveHash });
  }

  onStatus("buying");
  const hash = await walletClient.writeContract({
    account, chain: walletClient.chain, address: PROMO_SALE_ADDRESS, abi: PROMO_SALE_BYOM_ABI, functionName: "buyByom", args: [BigInt(markets), ref],
  });
  onStatus("confirming");
  const receipt = await publicClient.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error("BYOM purchase reverted.");

  const [ev] = parseEventLogs({ abi: PROMO_SALE_BYOM_ABI, eventName: "ByomPurchased", logs: receipt.logs });
  onStatus("done");
  return {
    hash,
    purchaseId: ev?.args.purchaseId,
    cost: formatUnits(costWei, USDT_DECIMALS),
    vibeUnits: ev ? Number(ev.args.vibeUnits) : 0,
  };
}
