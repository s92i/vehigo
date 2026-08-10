import { v2 as cloudinary } from "cloudinary";
import { randomUUID } from "node:crypto";

cloudinary.config({
  cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
  api_key: process.env.CLOUDINARY_API_KEY,
  api_secret: process.env.CLOUDINARY_API_SECRET,
});

const uploadOnCloudinary = async (file: Blob): Promise<string> => {
  if (!file.size) {
    throw new Error("The selected file is empty");
  }

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);
  const fileName =
    "name" in file && typeof file.name === "string" ? file.name : "";
  const isPdf =
    file.type === "application/pdf" || fileName.toLowerCase().endsWith(".pdf");
  const uploadOptions = isPdf
    ? {
        resource_type: "raw" as const,
        public_id: `partner-documents/${randomUUID()}.pdf`,
      }
    : { resource_type: "image" as const };

  return await new Promise((resolve, reject) => {
    const uploadStream = cloudinary.uploader.upload_stream(
      uploadOptions,
      (error, result) => {
        if (error) {
          reject(new Error(error.message ?? "Cloudinary upload failed"));
        } else if (!result?.secure_url) {
          reject(new Error("Cloudinary did not return an upload URL"));
        } else {
          resolve(result.secure_url);
        }
      },
    );
    uploadStream.end(buffer);
  });
};

export default uploadOnCloudinary;
