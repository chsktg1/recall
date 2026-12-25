import { mkdir, rename, readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
const model = "Xenova/all-MiniLM-L6-v2";
const path = "data/models/" + model;
await mkdir(path + "/onnx", { recursive: true });
const revision = "751bff37182d3f1213fa05d7196b954e230abad9";
const checksums = {
  "config.json":
    "7135149f7cffa1a573466c6e4d8423ed73b62fd2332c575bf738a0d033f70df7",
  "tokenizer.json":
    "da0e79933b9ed51798a3ae27893d3c5fa4a201126cef75586296df9b4d2c62a0",
  "tokenizer_config.json":
    "9261e7d79b44c8195c1cada2b453e55b00aeb81e907a6664974b4d7776172ab3",
  "onnx/model_quantized.onnx":
    "afdb6f1a0e45b715d0bb9b11772f032c399babd23bfc31fed1c170afc848bdb1",
};
async function digest(file) {
  return createHash("sha256")
    .update(await readFile(file))
    .digest("hex");
}
for (const [file, checksum] of Object.entries(checksums)) {
  const dest = path + "/" + file;
  if ((await digest(dest).catch(() => null)) === checksum) {
    console.log("Verified", file);
    continue;
  }
  console.log("Installing", file);
  execFileSync(
    "curl",
    [
      "-fsSL",
      "--retry",
      "3",
      "https://huggingface.co/" + model + "/resolve/" + revision + "/" + file,
      "-o",
      dest + ".part",
    ],
    { stdio: "inherit" },
  );
  if ((await digest(dest + ".part")) !== checksum)
    throw Error("Unexpected model checksum: " + file);
  await rename(dest + ".part", dest);
}
