/**
 * Pure Node-builtin helpers for resolving npm tarball URLs and extracting
 * entries from gzipped POSIX tar archives.
 *
 * Kept dependency-free (only `node:util` and `node:zlib`) so standalone CLI
 * scripts and signing jobs can import it without installing `node_modules`.
 */
/** Default cap for general tarballs (32 MiB). */
export declare const DEFAULT_MAX_TARBALL_DECOMPRESSED_BYTES: number;
/**
 * `dist.tarball` as an absolute URL.
 *
 * A registry behind a path prefix — Nexus, Verdaccio, a reverse proxy — may
 * answer that field as a relative path (`/dsh-plugin-catalog/-/…`). pnpm
 * resolves it against the registry; passing it straight to `fetch` threw
 * "Failed to parse URL" instead, the npm source dropped out of the list, and
 * the market read the catalog from somewhere else without saying so (#1117).
 *
 * A root-relative path and a bare one (`dsh-plugin-catalog/-/…`) are both
 * read under the registry's own directory, which is where the registry
 * serves them from. A leading `/` does not mean the host root here: such a
 * registry writes paths from its own mount point, and the host root answered
 * an HTML page that failed gunzip with "incorrect header check" (#1497).
 * npm's registry client joins these paths onto the registry the same way. A
 * path that already starts with the registry's prefix, and a
 * protocol-relative `//host/…`, follow the URL rules. Nothing is rewritten
 * when the field is already absolute.
 */
export declare function absoluteTarballUrl(tarball: string, registry: string): string;
/** Thrown when inflating a gzipped tarball exceeds the caller's byte cap (#1500). */
export declare class TarballTooLargeError extends Error {
    readonly maxBytes: number;
    constructor(maxBytes: number);
}
/**
 * One file's bytes from a gzipped tar, or null when it is not in there.
 *
 * Enforces an incremental `maxOutputLength` cap during inflation so a gzip
 * bomb cannot amplify memory before the size check runs.
 *
 * @param gz - the gzipped tarball.
 * @param wanted - the exact entry name, npm-style (`package/plugins.json`).
 * @param maxDecompressedBytes - maximum decompressed bytes allowed.
 */
export declare function fileFromTarball(gz: Buffer, wanted: string, maxDecompressedBytes?: number): Buffer | null;
/**
 * Extract multiple named files from a gzipped tar in a single bounded
 * decompression pass.
 */
export declare function extractFilesFromTarball<const K extends string>(gz: Buffer, wanted: readonly K[], maxDecompressedBytes?: number): Record<K, Buffer | null>;
/**
 * Async variant that decompresses on libuv's worker pool so a multi-megabyte
 * catalog tarball does not stall the host Node event loop (#1338).
 */
export declare function fileFromTarballAsync(gz: Buffer, wanted: string, maxDecompressedBytes?: number): Promise<Buffer | null>;
/**
 * A reader over one decompressed tarball, for callers that need several
 * entries out of the same download (#1260).
 *
 * The row-id precheck reads the package manifest and then the patch files the
 * manifest names; calling `fileFromTarballAsync` per file would gunzip the
 * same multi-megabyte artifact several times. Decompressing once and asking
 * for entries afterwards keeps the check off the install's critical path.
 *
 * @param gz - the gzipped tarball.
 * @returns a lookup: exact entry name → bytes, or null when absent.
 */
export declare function tarFileReaderAsync(gz: Buffer, maxDecompressedBytes?: number): Promise<(wanted: string) => Buffer | null>;
