import { FastifyRequest, FastifyReply } from 'fastify';
import { ImageService } from '../service/image.service';

export class ImageController {
  constructor(private imageService: ImageService) {}

  generateUploadSignature = async (req: FastifyRequest<{ Querystring: { publicId?: string } }>, reply: FastifyReply) => {
    try {
      const { publicId } = req.query;
      const result = this.imageService.generateUploadSignature(publicId);
      return reply.send({ success: true, data: result });
    } catch (error) {
      req.log.error(error);
      return reply.status(500).send({ success: false, error: 'Failed to generate signature' });
    }
  };

  generateServeUrl = async (req: FastifyRequest<{ Params: { publicId: string } }>, reply: FastifyReply) => {
    try {
      const { publicId } = req.params;
      if (!publicId) {
        return reply.status(400).send({ success: false, error: 'publicId is required' });
      }
      const url = this.imageService.generateServeUrl(publicId);
      return reply.send({ success: true, data: { url } });
    } catch (error) {
      req.log.error(error);
      return reply.status(500).send({ success: false, error: 'Failed to generate serve url' });
    }
  };
}
