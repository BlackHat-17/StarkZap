/**
 * PaymasterClient
 *
 * Submits a Starknet invoke transaction through a paymaster service.
 *
 * Environment variables:
 *   PAYMASTER_MODE  - "mock" (default) or "production"
 *   PAYMASTER_URL   - Required in production mode; the paymaster endpoint URL
 *
 * Requirements: 14.1, 14.2, 14.3
 */

const PAYMASTER_MODE = process.env.PAYMASTER_MODE ?? "mock";
const PAYMASTER_URL = process.env.PAYMASTER_URL;

/**
 * Submits a contract call through the configured paymaster.
 *
 * @param contractAddress - The Starknet contract address to invoke
 * @param calldata        - The calldata array for the invocation
 * @returns               - The transaction hash (fake in mock mode, real in production)
 */
export async function submitWithPaymaster(
  contractAddress: string,
  calldata: string[]
): Promise<string> {
  if (PAYMASTER_MODE !== "production") {
    console.log(
      "[PaymasterClient] Mock mode — skipping real submission",
      { contractAddress, calldata }
    );
    return `0xmock_${Date.now()}`;
  }

  if (!PAYMASTER_URL) {
    throw new Error(
      "[PaymasterClient] PAYMASTER_URL must be set in production mode"
    );
  }

  const response = await fetch(PAYMASTER_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ contractAddress, calldata }),
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(
      `[PaymasterClient] Paymaster request failed (${response.status}): ${text}`
    );
  }

  const data = (await response.json()) as { tx_hash: string };
  return data.tx_hash;
}
