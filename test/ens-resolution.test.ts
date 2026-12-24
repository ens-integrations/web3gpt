import { afterAll, beforeEach, describe, expect, mock, test } from "bun:test"
import type { Hex } from "viem"
import { encodeAbiParameters, zeroAddress } from "viem"
import { mainnet } from "viem/chains"

// ENS names must resolve through the Universal Resolver. Reading the ENSv1
// registry directly misses ENSv2, offchain and wildcard names.

const ADDRESS = "0x2222222222222222222222222222222222222222"
const realFetch = globalThis.fetch

let result: Hex = "0x"
const calledContracts: string[] = []

mock.module("server-only", () => ({}))

const { resolveAddress, resolveDomain } = await import("@/lib/actions/unstoppable-domains")

const universalResolverResult = (record: Hex) =>
  encodeAbiParameters([{ type: "bytes" }, { type: "address" }], [record, zeroAddress])

beforeEach(() => {
  calledContracts.length = 0
  globalThis.fetch = ((_url: string, init: RequestInit) => {
    const { id, params } = JSON.parse(String(init.body))
    calledContracts.push(params[0].to.toLowerCase())
    return Promise.resolve(Response.json({ id, jsonrpc: "2.0", result }))
  }) as typeof fetch
})

afterAll(() => {
  globalThis.fetch = realFetch
})

const universalResolver = mainnet.contracts.ensUniversalResolver.address.toLowerCase()

describe("ENS resolution", () => {
  test("resolves a name through the Universal Resolver", async () => {
    result = universalResolverResult(encodeAbiParameters([{ type: "address" }], [ADDRESS]))
    expect(await resolveDomain(" UR.integration-tests.eth ")).toBe(ADDRESS)
    expect(calledContracts).toEqual([universalResolver])
  })

  test("encodes another coin's record in that coin's address format", async () => {
    const record = "0x00149b976cb07509043bd44a2994f618ccaa3887d5aa"
    result = universalResolverResult(encodeAbiParameters([{ type: "bytes" }], [record]))
    expect(await resolveDomain("luc.eth", "btc")).toBe("bc1qnwtkevr4pyzrh4z29x20vxxv4gug04d2k4aw4n")
    expect(calledContracts).toEqual([universalResolver])
  })

  test("rejects an unknown ticker without a request", async () => {
    await expect(resolveDomain("luc.eth", "NOPE")).rejects.toThrow("NOPE is not supported")
    expect(calledContracts).toEqual([])
  })

  test("looks up an address's primary name through the Universal Resolver", async () => {
    result = encodeAbiParameters(
      [{ type: "string" }, { type: "address" }, { type: "address" }],
      ["vitalik.eth", zeroAddress, zeroAddress]
    )
    expect(await resolveAddress(ADDRESS)).toBe("vitalik.eth")
    expect(calledContracts).toEqual([universalResolver])
  })

  test("rejects an address that is not an Ethereum one without a request", async () => {
    await expect(resolveAddress("bc1qnwtkevr4pyzrh4z29x20vxxv4gug04d2k4aw4n")).rejects.toThrow("is invalid")
    expect(calledContracts).toEqual([])
  })
})
