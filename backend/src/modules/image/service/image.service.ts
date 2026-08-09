import { v2 as cloudinary } from 'cloudinary';
import { config } from '../../../config/app';

cloudinary.config({
  cloud_name: config.cloudinary.cloudName,
  api_key: config.cloudinary.apiKey,
  api_secret: config.cloudinary.apiSecret,
});

export class ImageService {
  generateUploadSignature(publicId?: string) {
    const timestamp = Math.round(new Date().getTime() / 1000);
    const folder = config.cloudinary.folder;
    
    const paramsToSign: Record<string, any> = {
      timestamp,
      folder,
    };
    
    if (publicId) {
      paramsToSign.public_id = publicId;
    }

    const signature = cloudinary.utils.api_sign_request(
      paramsToSign,
      config.cloudinary.apiSecret!
    );

    return {
      signature,
      timestamp,
      cloudName: config.cloudinary.cloudName,
      apiKey: config.cloudinary.apiKey,
      folder,
      ...(publicId && { public_id: publicId })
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
