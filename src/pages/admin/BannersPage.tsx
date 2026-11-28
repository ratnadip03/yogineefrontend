import React, { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowUp, Edit, Eye, Layers, Plus, Trash2, Video } from 'lucide-react';
import toast from 'react-hot-toast';
import { AdvertisementSlider } from '../../components/home';
import {
  Badge, Button, ConfirmDialog, FileUpload, Input, Modal, Select, Textarea,
} from '../../components/ui';
import { getAdminBannerService } from '../../services';
import type { Banner, BannerMediaType, BannerPlacement } from '../../types';

export const BannersPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [activePlacement, setActivePlacement] = useState<BannerPlacement>('banner_1');

  const { data: allBanners = [] } = useQuery({
    queryKey: ['admin', 'banners'],
    queryFn: () => getAdminBannerService().getAll(),
  });

  const banners = allBanners
    .filter((b) => (b.placement || 'banner_1') === activePlacement)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const [modalOpen, setModalOpen] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [editing, setEditing] = useState<Banner | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Banner | null>(null);

  const [placement, setPlacement] = useState<BannerPlacement>('banner_1');
  const [mediaType, setMediaType] = useState<BannerMediaType>('image');
  const [title, setTitle] = useState('');
  const [subheading, setSubheading] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [description, setDescription] = useState('');
  const [videoUrl, setVideoUrl] = useState('');
  const [posterImage, setPosterImage] = useState('');
  const [focalPoint, setFocalPoint] = useState('center center');
  const [indexCaption, setIndexCaption] = useState('NATURE MEETS NURTURE');
  const [durationSeconds, setDurationSeconds] = useState(7);
  const [detectedVideoDuration, setDetectedVideoDuration] = useState<number | null>(null);
  const [buttonText, setButtonText] = useState('Discover the collection');
  const [buttonLink, setButtonLink] = useState('/shop');
  const [secondaryButtonText, setSecondaryButtonText] = useState('');
  const [secondaryButtonLink, setSecondaryButtonLink] = useState('');
  const [desktopImages, setDesktopImages] = useState<string[]>([]);
  const [mobileImages, setMobileImages] = useState<string[]>([]);
  const [isActive, setIsActive] = useState(true);

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: ['admin', 'banners'] });
    await queryClient.invalidateQueries({ queryKey: ['banners'] });
  };

  const openCreate = () => {
    setEditing(null);
    setPlacement(activePlacement);
    setMediaType('image');
    setTitle('');
    setSubheading('');
    setSubtitle('');
    setDescription('');
    setVideoUrl('');
    setPosterImage('');
    setFocalPoint('center center');
    setIndexCaption('NATURE MEETS NURTURE');
    setDurationSeconds(7);
    setDetectedVideoDuration(null);
    setButtonText('');
    setButtonLink(activePlacement === 'banner_1' ? '/shop' : '/product/yoginee-bhringa-hair-oil-100ml');
    setSecondaryButtonText('');
    setSecondaryButtonLink('');
    setDesktopImages([]);
    setMobileImages([]);
    setIsActive(true);
    setModalOpen(true);
  };

  const openEdit = (b: Banner) => {
    setEditing(b);
    setPlacement(b.placement || 'banner_1');
    setMediaType(b.mediaType || 'image');
    setTitle(b.title?.trim() === '.' ? '' : (b.title || ''));
    setSubheading(b.subheading || '');
    setSubtitle(b.subtitle || '');
    setDescription(b.description || '');
    setVideoUrl(b.videoUrl || '');
    setPosterImage(b.posterImage || '');
    setFocalPoint(b.focalPoint || 'center center');
    setIndexCaption(b.indexCaption || 'NATURE MEETS NURTURE');
    setDurationSeconds(b.durationSeconds ?? 7);
    setDetectedVideoDuration(null);
    setButtonText(b.buttonText || '');
    setButtonLink(b.buttonLink || '/shop');
    setSecondaryButtonText(b.secondaryButtonText || '');
    setSecondaryButtonLink(b.secondaryButtonLink || '');
    setDesktopImages(b.desktopImage ? [b.desktopImage] : []);
    setMobileImages(b.mobileImage ? [b.mobileImage] : []);
    setIsActive(b.isActive);
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!buttonLink.trim()) {
      return toast.error('Redirect URL is required');
    }
    const effectiveTitle = title.trim() === '.' ? '' : title.trim();
    const svc = getAdminBannerService();
    const resolvedDesktop =
      desktopImages[0] ?? (posterImage.trim() || '/assets/banners/campaign-brand-hero-desktop.webp');
    const resolvedMobile =
      mobileImages[0] ?? (desktopImages[0] ? desktopImages[0] : posterImage.trim() || '/assets/banners/campaign-brand-hero-mobile.webp');

    const payload = {
      placement,
      mediaType,
      title: effectiveTitle,
      subheading: subheading.trim(),
      subtitle: subtitle.trim(),
      description: description.trim(),
      videoUrl: videoUrl.trim() || undefined,
      posterImage: posterImage.trim() || undefined,
      focalPoint: focalPoint || 'center center',
      indexCaption: indexCaption.trim() || undefined,
      durationSeconds: Math.max(2, Math.min(120, Number(durationSeconds) || 7)),
      buttonText: buttonText.trim(),
      buttonLink: buttonLink.trim(),
      secondaryButtonText: secondaryButtonText.trim() || undefined,
      secondaryButtonLink: secondaryButtonLink.trim() || undefined,
      desktopImage: resolvedDesktop,
      mobileImage: resolvedMobile,
      sortOrder: editing?.sortOrder ?? banners.length + 1,
      isActive,
    };

    try {
      if (editing) {
        await svc.update(editing.id, payload);
        toast.success('Banner updated');
      } else {
        await svc.create(payload);
        toast.success('Banner created');
      }
      setModalOpen(false);
      await refresh();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to save banner');
    }
  };

  const move = async (idx: number, delta: -1 | 1) => {
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= banners.length) return;
    const ids = banners.map((b) => b.id);
    const [m] = ids.splice(idx, 1);
    ids.splice(nextIdx, 0, m);
    await getAdminBannerService().reorder(ids);
    await refresh();
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    try {
      await getAdminBannerService().delete(deleteTarget.id);
      toast.success('Banner deleted');
      setDeleteTarget(null);
      await refresh();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to delete banner');
    }
  };

  const handleToggleActive = async (b: Banner) => {
    try {
      await getAdminBannerService().update(b.id, { isActive: !b.isActive });
      toast.success(b.isActive ? 'Slide deactivated' : 'Slide activated');
      await refresh();
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update slide status');
    }
  };

  const activeCount = banners.filter((b) => b.isActive).length;
  const inactiveCount = banners.length - activeCount;

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-text-primary">Homepage Advertisement Carousels</h1>
          <p className="text-sm text-text-secondary">
            Manage Banner 1 (Top Hero Carousel) and Banner 2 (Mid-Page Promotional Carousel).
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            leftIcon={<Eye className="h-4 w-4" />}
            onClick={() => setPreviewOpen(true)}
            disabled={banners.filter((b) => b.isActive).length === 0}
          >
            Preview Carousel
          </Button>
          <Button leftIcon={<Plus className="h-4 w-4" />} onClick={openCreate}>
            Add Slide
          </Button>
        </div>
      </div>

      {/* Placement Tabs */}
      <div className="flex gap-2 border-b border-border pb-1">
        <button
          type="button"
          onClick={() => setActivePlacement('banner_1')}
          className={`px-5 py-2.5 text-sm font-medium rounded-t-lg transition-colors cursor-pointer ${
            activePlacement === 'banner_1'
              ? 'border-b-2 border-primary text-primary font-bold bg-white'
              : 'text-text-secondary hover:text-text-primary'
          }`}
        >
          Banner 1: Hero Carousel (
          {allBanners.filter((b) => (b.placement || 'banner_1') === 'banner_1').length})
        </button>
        <button
          type="button"
          onClick={() => setActivePlacement('banner_2')}
          className={`px-5 py-2.5 text-sm font-medium rounded-t-lg transition-colors cursor-pointer ${
            activePlacement === 'banner_2'
              ? 'border-b-2 border-primary text-primary font-bold bg-white'
              : 'text-text-secondary hover:text-text-primary'
          }`}
        >
          Banner 2: Promotional Carousel (
          {allBanners.filter((b) => b.placement === 'banner_2').length})
        </button>
      </div>

      {/* Active/Inactive Count Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-white border border-border px-4 py-2.5 text-xs">
        <div className="flex items-center gap-4">
          <span className="font-semibold text-text-primary">
            Active Slides: <span className="text-emerald-700">{activeCount}</span>
          </span>
          <span className="text-text-secondary">
            Hidden / Inactive: <span className="font-medium text-text-primary">{inactiveCount}</span>
          </span>
          <span className="text-text-secondary">Total: {banners.length}</span>
        </div>
        {activeCount === 0 && (
          <span className="text-amber-700 font-medium">
            Warning: No active slides for this placement. Storefront falls back to the approved default Yoginee creative.
          </span>
        )}
      </div>

      <div className="space-y-4">
        {banners.length === 0 ? (
          <div className="bg-white rounded-xl border border-border p-12 text-center text-text-secondary">
            <Layers className="h-10 w-10 mx-auto mb-3 opacity-40" />
            <p>No slides configured for this carousel yet.</p>
            <Button size="sm" onClick={openCreate} className="mt-3">
              Add First Slide
            </Button>
          </div>
        ) : (
          banners.map((b, idx) => (
            <div
              key={b.id}
              className="rounded-xl border border-border bg-white p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 shadow-sm"
            >
              <div className="flex items-start gap-4 min-w-0">
                <div className="h-24 w-36 rounded-lg bg-primary-dark text-cream flex items-center justify-center overflow-hidden shrink-0 text-xs text-center p-2 relative">
                  {b.mediaType === 'video' ? (
                    <div className="flex flex-col items-center gap-1 text-gold">
                      <Video className="h-6 w-6" />
                      <span className="text-[10px]">Video Slide</span>
                    </div>
                  ) : b.desktopImage ? (
                    <img src={b.desktopImage} alt={b.title} className="w-full h-full object-cover" />
                  ) : (
                    <span className="opacity-80">Default Slide</span>
                  )}
                  {b.mediaType === 'video' && (
                    <span className="absolute top-1 right-1 bg-black/70 text-[9px] px-1.5 py-0.5 rounded text-white font-mono">
                      VIDEO
                    </span>
                  )}
                </div>
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <h3 className="font-semibold text-base text-text-primary truncate">
                      {b.title?.replace(/^\.$/, '').trim() || `Slide #${idx + 1} (Image-only clickable)`}
                    </h3>
                    <Badge variant={b.isActive ? 'success' : 'secondary'} size="sm">
                      {b.isActive ? 'Active' : 'Hidden'}
                    </Badge>
                    <Badge variant="secondary" size="sm">
                      {b.placement === 'banner_2' ? 'Banner 2 (Promo)' : 'Banner 1 (Hero)'}
                    </Badge>
                  </div>
                  {b.subheading && (
                    <p className="text-xs font-mono text-primary font-medium tracking-wide">
                      {b.subheading}
                    </p>
                  )}
                  {(b.description || b.subtitle) && (
                    <p className="text-xs sm:text-sm text-text-secondary line-clamp-2">
                      {b.description || b.subtitle}
                    </p>
                  )}
                  <div className="flex gap-4 text-xs text-primary pt-1 flex-wrap">
                    <span>
                      {b.mediaType === 'video'
                        ? 'Timing: Plays full video until completion'
                        : `Duration: ${b.durationSeconds ?? 7}s`}
                    </span>
                    <span>
                      Crop: {b.focalPoint || 'center center'}
                    </span>
                    <span>
                      {b.placement === 'banner_1' || !b.buttonText?.trim()
                        ? `Click Redirect: → ${b.buttonLink}`
                        : `Primary CTA: "${b.buttonText}" → ${b.buttonLink}`}
                    </span>
                    {b.placement === 'banner_2' && b.secondaryButtonText && (
                      <span className="text-text-secondary">
                        Secondary CTA: &ldquo;{b.secondaryButtonText}&rdquo; &rarr; {b.secondaryButtonLink}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-1 self-end sm:self-center shrink-0">
                <Button
                  size="sm"
                  variant={b.isActive ? 'outline' : 'primary'}
                  onClick={() => void handleToggleActive(b)}
                  title={b.isActive ? 'Deactivate slide' : 'Activate slide'}
                >
                  {b.isActive ? 'Deactivate' : 'Activate'}
                </Button>
                <button
                  type="button"
                  onClick={() => void move(idx, -1)}
                  disabled={idx === 0}
                  className="p-2 rounded hover:bg-gray-100 disabled:opacity-30 cursor-pointer"
                  title="Move slide up"
                >
                  <ArrowUp className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => void move(idx, 1)}
                  disabled={idx === banners.length - 1}
                  className="p-2 rounded hover:bg-gray-100 disabled:opacity-30 cursor-pointer"
                  title="Move slide down"
                >
                  <ArrowDown className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => openEdit(b)}
                  className="p-2 rounded hover:bg-gray-100 text-primary cursor-pointer"
                  title="Edit slide"
                >
                  <Edit className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setDeleteTarget(b)}
                  className="p-2 rounded hover:bg-gray-100 text-rose-600 cursor-pointer"
                  title="Delete slide"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Edit / Create Modal */}
      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? 'Edit Carousel Slide' : 'Create Carousel Slide'}
        size="lg"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Select
              label="Carousel Placement"
              value={placement}
              onChange={(e) => setPlacement(e.target.value as BannerPlacement)}
              options={[
                { value: 'banner_1', label: 'Banner 1 (Hero Carousel)' },
                { value: 'banner_2', label: 'Banner 2 (Mid-Page Promotional Carousel)' },
              ]}
            />
            <Select
              label="Media Format"
              value={mediaType}
              onChange={(e) => setMediaType(e.target.value as BannerMediaType)}
              options={[
                { value: 'image', label: 'Still Photography (Desktop / Mobile)' },
                { value: 'video', label: 'Video (MP4 / WebM)' },
              ]}
            />
          </div>

          {placement === 'banner_1' ? (
            <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-900">
              <strong>Image-Only Clickable Hero Banner:</strong> Banner 1 renders only the uploaded image with no overlaid text. Clicking anywhere on the image redirects customers to the Click Redirect URL below.
            </div>
          ) : (
            <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3.5 py-2.5 text-xs text-emerald-900">
              <strong>Clickable Banner 2 (Optional Overlays):</strong> The whole image is clickable and redirects to the Destination URL below. Leave the text/button boxes empty for a clean image-only banner — only boxes you fill will appear on the slide.
            </div>
          )}

          <Input
            label={
              placement === 'banner_1'
                ? 'Slide Label / Image Alt Text (for accessibility & admin reference)'
                : 'Heading (optional — leave blank for image-only banner)'
            }
            placeholder={
              placement === 'banner_1'
                ? 'e.g. Festive Offer Banner — 10% Off'
                : 'Leave empty to hide heading, or enter headline...'
            }
            value={title}
            onChange={(e) => setTitle(e.target.value)}
          />

          {placement === 'banner_2' && (
            <>
              <Input
                label="Eyebrow / Subheading (optional)"
                placeholder="Leave blank to hide"
                value={subheading}
                onChange={(e) => setSubheading(e.target.value)}
              />

              <Input
                label="Subtitle (optional)"
                placeholder="Leave blank to hide"
                value={subtitle}
                onChange={(e) => setSubtitle(e.target.value)}
              />

              <Textarea
                label="Description Body (optional)"
                placeholder="Leave blank to hide description overlay"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={2}
              />
            </>
          )}

          {mediaType === 'video' ? (
            <div className="space-y-3 bg-muted/40 p-4 rounded-lg border border-border">
              <div className="rounded-md bg-amber-50 border border-amber-200 px-3 py-2 text-xs text-amber-900">
                Video slides play muted in full-bleed and automatically advance only after playback finishes (<strong>ended</strong> event) rather than using the image timer.
              </div>
              <FileUpload
                label="Upload Video Advertisement (.mp4, .webm, .mov up to 30 MB)"
                accept="video/mp4,video/webm,video/quicktime"
                folder="banners"
                isVideo
                multiple={false}
                maxFiles={1}
                urls={videoUrl ? [videoUrl] : []}
                onChange={(urls) => {
                  setVideoUrl(urls[0] || '');
                  setDetectedVideoDuration(null);
                }}
                helperText="Stored directly in Laravel public/banners storage (MP4, WebM, MOV up to 30 MB)."
              />
              <Input
                label="Or Video File URL (.mp4 or .webm)"
                placeholder="https://... or /storage/banners/..."
                value={videoUrl}
                onChange={(e) => {
                  setVideoUrl(e.target.value);
                  setDetectedVideoDuration(null);
                }}
              />
              {videoUrl && (
                <div className="rounded-lg overflow-hidden border border-border bg-black/90 p-2 space-y-1">
                  <video
                    src={videoUrl}
                    controls
                    muted
                    className="w-full max-h-44 object-contain"
                    onLoadedMetadata={(e) => {
                      const d = e.currentTarget.duration;
                      if (Number.isFinite(d) && d > 0) setDetectedVideoDuration(d);
                    }}
                  />
                  {detectedVideoDuration !== null && (
                    <p className="text-xs text-amber-200 font-mono px-1">
                      Actual Video Duration: {detectedVideoDuration.toFixed(1)}s (will play completely before advancing)
                    </p>
                  )}
                </div>
              )}
              <FileUpload
                label="Poster Image (shown while video loads or if autoplay is blocked)"
                folder="banners"
                target="poster"
                multiple={false}
                maxFiles={1}
                urls={posterImage ? [posterImage] : []}
                onChange={(urls) => setPosterImage(urls[0] || '')}
                helperText="Recommended 1472×640 px · JPEG, PNG, or WebP up to 10 MB · Stored on Laravel server"
              />
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <FileUpload
                  label="Desktop Image (1472×640 recommended)"
                  folder="banners"
                  target="desktop"
                  multiple={false}
                  urls={desktopImages}
                  onChange={setDesktopImages}
                  maxFiles={1}
                  helperText="Recommended 1472×640 px · JPEG, PNG, or WebP up to 10 MB · Stored on Laravel server"
                />
                <FileUpload
                  label="Mobile Image (750×800 recommended)"
                  folder="banners"
                  target="mobile"
                  multiple={false}
                  urls={mobileImages}
                  onChange={setMobileImages}
                  maxFiles={1}
                  helperText="Recommended 750×800 px · JPEG, PNG, or WebP up to 10 MB · Stored on Laravel server"
                />
              </div>
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <Select
              label="Crop / Focal Position"
              value={focalPoint}
              onChange={(e) => setFocalPoint(e.target.value)}
              options={[
                { value: 'center center', label: 'Center (Default)' },
                { value: '65% center', label: 'Right Subject Focus' },
                { value: '35% center', label: 'Left Subject Focus' },
                { value: 'center top', label: 'Top Align' },
                { value: 'center bottom', label: 'Bottom Align' },
              ]}
            />
            <Input
              label={mediaType === 'video' ? 'Image Fallback Duration (s)' : 'Image Display Duration (s)'}
              type="number"
              min={2}
              max={120}
              value={String(durationSeconds)}
              onChange={(e) => setDurationSeconds(Math.max(2, Math.min(120, Number(e.target.value) || 7)))}
            />
            <Input
              label="Bottom Index Caption"
              placeholder="NATURE MEETS NURTURE"
              value={indexCaption}
              onChange={(e) => setIndexCaption(e.target.value)}
            />
          </div>

          <div className={placement === 'banner_1' ? 'space-y-4' : 'grid grid-cols-1 sm:grid-cols-2 gap-4'}>
            {placement === 'banner_2' && (
              <Input
                label="Primary Button Text (optional)"
                placeholder="Leave blank for clickable image only"
                value={buttonText}
                onChange={(e) => setButtonText(e.target.value)}
              />
            )}
            <Input
              label={
                placement === 'banner_1'
                  ? 'Click Redirect URL / Offer Link *'
                  : 'Click Redirect / Button Destination URL *'
              }
              placeholder="e.g. /product/yoginee-bhringa-hair-oil-100ml or /shop"
              value={buttonLink}
              onChange={(e) => setButtonLink(e.target.value)}
              required
            />
          </div>

          {placement === 'banner_2' && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Input
                label="Secondary Button Text (optional)"
                placeholder="e.g. Explore Ritual"
                value={secondaryButtonText}
                onChange={(e) => setSecondaryButtonText(e.target.value)}
              />
              <Input
                label="Secondary Button Destination (optional)"
                placeholder="e.g. #philosophy or /info"
                value={secondaryButtonLink}
                onChange={(e) => setSecondaryButtonLink(e.target.value)}
              />
            </div>
          )}

          <div className="flex items-center gap-2 pt-2">
            <input
              type="checkbox"
              id="banner-is-active"
              checked={isActive}
              onChange={(e) => setIsActive(e.target.checked)}
              className="h-4 w-4 rounded border-border text-primary cursor-pointer"
            />
            <label htmlFor="banner-is-active" className="text-sm font-medium text-text-primary cursor-pointer">
              Active on Storefront
            </label>
          </div>

          <div className="flex justify-end gap-3 pt-3">
            <Button variant="outline" type="button" onClick={() => setModalOpen(false)}>
              Cancel
            </Button>
            <Button type="submit">Save Slide</Button>
          </div>
        </form>
      </Modal>

      <ConfirmDialog
        isOpen={!!deleteTarget}
        title="Delete Slide"
        message={`Are you sure you want to remove slide "${deleteTarget?.title}"?`}
        confirmText="Delete"
        isDanger
        onConfirm={handleDelete}
        onClose={() => setDeleteTarget(null)}
      />

      {/* Live Carousel Preview Modal */}
      <Modal
        isOpen={previewOpen}
        onClose={() => setPreviewOpen(false)}
        title={`Live Preview: ${activePlacement === 'banner_1' ? 'Banner 1 (Full-Screen Hero)' : 'Banner 2 (Promotional Carousel)'}`}
        size="full"
      >
        <div className="horizons-storefront rounded-lg overflow-hidden border border-border">
          <AdvertisementSlider
            banners={banners.filter((b) => b.isActive)}
            variant={activePlacement === 'banner_1' ? 'hero' : 'promo'}
            previewMode
          />
        </div>
      </Modal>
    </div>
  );
};
