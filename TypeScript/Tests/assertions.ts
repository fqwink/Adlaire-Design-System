export function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

// Compare JSON-like records by own keys. Array order is part of the contract.
function equal(actual: unknown, expected: unknown): boolean {
  if (Object.is(actual, expected)) return true;
  if (
    actual === null || expected === null || typeof actual !== "object" ||
    typeof expected !== "object"
  ) return false;
  if (Array.isArray(actual) || Array.isArray(expected)) {
    if (
      !Array.isArray(actual) || !Array.isArray(expected) ||
      actual.length !== expected.length
    ) return false;
  }
  const keys = Object.keys(actual);
  return keys.length === Object.keys(expected).length &&
    keys.every((key) =>
      Object.hasOwn(expected, key) &&
      equal(Reflect.get(actual, key), Reflect.get(expected, key))
    );
}

export function assertEquals(
  actual: unknown,
  expected: unknown,
  message: string,
): void {
  if (!equal(actual, expected)) {
    throw new Error(
      `${message}: expected ${JSON.stringify(expected)}, got ${
        JSON.stringify(actual)
      }`,
    );
  }
}

export function unique(values: readonly string[]): readonly string[] {
  return Array.from(new Set(values));
}

export async function withGlobals(
  values: Record<string, unknown>,
  run: () => Promise<void>,
): Promise<void> {
  const originals = new Map<string, PropertyDescriptor | undefined>();
  try {
    for (const [key, value] of Object.entries(values)) {
      originals.set(key, Object.getOwnPropertyDescriptor(globalThis, key));
      Object.defineProperty(globalThis, key, { value, configurable: true });
    }
    await run();
  } finally {
    for (const [key, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, key, descriptor);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
}
