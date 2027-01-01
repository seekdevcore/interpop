import { VideoEmbed } from '@/components/ui/VideoEmbed';
import { VIDEO } from './video';

export function VideoPlayer() {
  return (
    <VideoEmbed
      src={`https://www.youtube-nocookie.com/embed/${VIDEO.id}?autoplay=1`}
      title={`Para entender soft power: ${VIDEO.title}, do canal ${VIDEO.channel}`}
    >
      <p className="about-video__title" lang={VIDEO.lang}>
        {VIDEO.title}
      </p>
    </VideoEmbed>
  );
}
