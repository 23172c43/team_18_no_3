export default function ImageModal({ open = true, isOpen, src, imageUrl, alt = 'Ảnh đại diện', onClose }) {
  const visible = isOpen ?? open; const image = src ?? imageUrl;
  if (!visible || !image) return null;
  return <div className="image-modal" role="presentation" onClick={onClose}>
    <button type="button" className="image-modal__close" aria-label="Đóng" onClick={onClose}>×</button>
    <img src={image} alt={alt} className="image-modal__image" onClick={(event) => event.stopPropagation()} />
  </div>;
}

