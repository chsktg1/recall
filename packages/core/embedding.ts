import { env, pipeline } from "@xenova/transformers";
import { resolve } from "node:path";
import { existsSync } from "node:fs";
export type Embed = (texts: string[]) => Promise<Float32Array[]>;
export async function createEmbedder(): Promise<Embed> {
  env.allowRemoteModels = false;
  env.localModelPath = resolve("data/models") + "/";
  env.useFSCache = false;
  if (
    !existsSync(
      resolve(
        env.localModelPath,
        "Xenova/all-MiniLM-L6-v2/onnx/model_quantized.onnx",
      ),
    )
  )
    throw Error(
      "MiniLM is missing. Run npm run setup from the repository root first.",
    );
  const model = await pipeline(
    "feature-extraction",
    "Xenova/all-MiniLM-L6-v2",
    { quantized: true, local_files_only: true },
  );
  return async (texts) => {
    const output = await model(texts, { pooling: "mean", normalize: true });
    return texts.map(
      (_, i) =>
        new Float32Array(
          output.data.slice(i * 384, (i + 1) * 384) as Float32Array,
        ),
    );
  };
}
