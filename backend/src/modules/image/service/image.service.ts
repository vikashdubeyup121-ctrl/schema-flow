import { v2 as cloudinary } from 'cloudinary';
import { config } from '../../../config/app';

cloudinary.config({
  cloud_name: config.cloudinary.cloudName,
  api_key: config.cloudinary.apiKey,
  api_secret: config.cloudinary.apiSecret,
});

export class ImageService {
  generateUploadSignature() {
    const timestamp = Math.round(new Date().getTime() / 1000);
    const folder = config.cloudinary.folder;
    const signature = cloudinary.utils.api_sign_request(
      {
        timestamp,
        folder,
      },
      config.cloudinary.apiSecret!
    );

    return {
      signature,
      timestamp,
      cloudName: config.cloudinary.cloudName,
      apiKey: config.cloudinary.apiKey,
      folder,
    };
  }

  generateServeUrl(publicId: string) {
    const url = cloudinary.url(publicId, {
      sign_url: true,
      secure: true,
    });
    return url;
  }
}
