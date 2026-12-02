import React from 'react';
import { MediaStudioModal, type MediaStudioPayload } from './MediaStudioModal';

interface CreateStoryModalProps {
  isOpen: boolean;
  onClose: () => void;
  onPublishStory: (payload: MediaStudioPayload) => Promise<void> | void;
  isAdmin?: boolean;
  defaultIsOfficial?: boolean;
}

export const CreateStoryModal: React.FC<CreateStoryModalProps> = ({
  isOpen,
  onClose,
  onPublishStory,
  isAdmin = false,
  defaultIsOfficial = false
}) => {
  return (
    <MediaStudioModal
      isOpen={isOpen}
      onClose={onClose}
      target="story"
      initialMode="image"
      isAdmin={isAdmin}
      defaultIsOfficial={defaultIsOfficial}
      onPublish={onPublishStory}
    />
  );
};
