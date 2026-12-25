import { FastifyInstance } from 'fastify';
import { ImageController } from '../controller/image.controller';
import { ImageService } from '../service/image.service';
import { config } from '../../../config/app';
import { authMiddleware } from '../../auth/middleware/auth.middleware';

export async function imageRoutes(app: FastifyInstance) {
  const imageService = new ImageService();
  const imageController = new ImageController(imageService);

  app.get<{ Querystring: { publicId?: string } }>('/upload-signature', {
    preHandler: [authMiddleware],
    config: {
      rateLimit: {
        max: config.rateLimit.uploadSignature,
        timeWindow: '1 minute'
      }
    }
  }, imageController.generateUploadSignature);

  app.get('/serve/:publicId', {
    config: {
      rateLimit: {
        max: config.rateLimit.serveImage,
        timeWindow: '1 minute'
      }
    }
  }, imageController.generateServeUrl);
}
