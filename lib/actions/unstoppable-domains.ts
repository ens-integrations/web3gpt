import "server-only"
import { formatsByName } from "@ensdomains/address-encoder"
import { Resolution } from "@unstoppabledomains/resolution"
import type { Address } from "viem"
import { createPublicClient, http } from "viem"
import { mainnet } from "viem/chains"
import { normalize } from "viem/ens"
import { withTimeout } from "@/lib/with-timeout"

// The resolution library takes no timeout and queries several RPC endpoints.
export const RESOLUTION_TIMEOUT_MS = 15_000

// Server-only: prefer the unprefixed name so the key is never inlined into client bundles.
// NEXT_PUBLIC_INFURA_API_KEY is kept as a fallback for existing deployments.
const INFURA_API_KEY = process.env.INFURA_API_KEY || process.env.NEXT_PUBLIC_INFURA_API_KEY

// ENS goes through viem, which reads the Universal Resolver and follows CCIP-Read.
// The resolution library reads the ENSv1 registry directly, so it can't see ENSv2,
// offchain or wildcard names.
const ensClient = createPublicClient({
  chain: mainnet,
  transport: http(`https://mainnet.infura.io/v3/${INFURA_API_KEY}`),
})

const resolution = new Resolution({
  sourceConfig: {
    uns: {
      locations: {
        Layer1: {
          network: "mainnet",
          url: `https://mainnet.infura.io/v3/${INFURA_API_KEY}`,
        },
        Layer2: {
          network: "polygon-mainnet",
          url: `https://polygon-mainnet.infura.io/v3/${INFURA_API_KEY}`,
        },
      },
    },
    zns: {
      network: "mainnet",
      url: "https://api.zilliqa.com",
    },
  },
})

const resolveEnsName = async (domain: string, ticker: string) => {
  const name = normalize(domain)
  const symbol = ticker.toUpperCase()
  if (symbol === "ETH") {
    return ensClient.getEnsAddress({ name })
  }

  const format = formatsByName[symbol]
  if (!format) {
    throw new Error(`${ticker} is not supported`)
  }
  // Records for other coins come back as raw bytes, in the coin's own binary format.
  const record = await ensClient.getEnsAddress({ coinType: BigInt(format.coinType), name })
  return record && format.encoder(Buffer.from(record.slice(2), "hex"))
}

const lookUpAddress = async (address: string) =>
  (await ensClient.getEnsName({ address: address as Address })) ?? (await resolution.reverse(address))

export const resolveDomain = async (domain: string, ticker = "ETH") => {
  const name = domain.trim().toLowerCase()
  const address = await withTimeout(
    name.endsWith(".eth") ? resolveEnsName(name, ticker) : resolution.addr(domain, ticker),
    RESOLUTION_TIMEOUT_MS,
    `Resolving ${domain} timed out. Try again later.`
  )
  return address
}

export const resolveAddress = async (address: string) => {
  const domain = await withTimeout(
    lookUpAddress(address),
    RESOLUTION_TIMEOUT_MS,
    `Resolving ${address} timed out. Try again later.`
  )
  return domain
}
