import React, { useState } from 'react';
import { CheckCircle2, MessageSquarePlus, Star, X } from 'lucide-react';
import { useReviews, useSubmitReview } from '../../hooks';
import type { ReviewMedia } from '../../types';

export const CustomerReviewsSection: React.FC = () => {
  const { data: reviewsRes, isLoading } = useReviews();
  const submitMutation = useSubmitReview();

  // Review submission modal state
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState(0);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [formError, setFormError] = useState<string | null>(null);
  const [formSuccess, setFormSuccess] = useState<string | null>(null);

  // Lightbox state
  const [lightboxMedia, setLightboxMedia] = useState<ReviewMedia | null>(null);
  const [submittedPending, setSubmittedPending] = useState<{
    id: string;
    displayName: string;
    rating: number;
    title: string;
    body: string;
  }[]>(() => {
    try {
      const raw = sessionStorage.getItem('yh_pending_reviews');
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  });

  const reviews = reviewsRes?.data || [];
  const stats = reviewsRes?.stats || {
    averageRating: 5.0,
    totalReviews: reviews.length,
    ratingDistribution: { 5: reviews.length, 4: 0, 3: 0, 2: 0, 1: 0 },
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files) {
      const selected = Array.from(e.target.files).slice(0, 3);
      setFiles(selected);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setFormSuccess(null);

    if (displayName.trim().length < 2) {
      setFormError('Please provide your name (at least 2 characters).');
      return;
    }
    if (title.trim().length < 3) {
      setFormError('Please provide a descriptive review title.');
      return;
    }
    if (body.trim().length < 10) {
      setFormError('Please write a detailed review of at least 10 characters.');
      return;
    }

    try {
      const created = await submitMutation.mutateAsync({
        displayName: displayName.trim(),
        rating,
        title: title.trim(),
        body: body.trim(),
        media: files.length > 0 ? files : undefined,
      });

      setSubmittedPending((prev) => {
        const next = [
          {
            id: created?.id || String(Date.now()),
            displayName: displayName.trim(),
            rating,
            title: title.trim(),
            body: body.trim(),
          },
          ...prev,
        ].slice(0, 3);
        try {
          sessionStorage.setItem('yh_pending_reviews', JSON.stringify(next));
        } catch {
          // ignore sessionStorage limits
        }
        return next;
      });

      setFormSuccess('Thank you! Your review has been saved to the database and will appear publicly once approved by an administrator.');
      // Reset fields
      setDisplayName('');
      setTitle('');
      setBody('');
      setFiles([]);
      setRating(5);
      setTimeout(() => {
        setIsModalOpen(false);
        setFormSuccess(null);
      }, 3500);
    } catch (err: any) {
      const errMsg =
        err?.response?.data?.message ||
        err?.message ||
        'Could not submit review. Please check your submission.';
      setFormError(errMsg);
    }
  };

  return (
    <section className="reviews-section" id="reviews">
      <div className="reviews-header-block">
        <div>
          <span className="eyebrow" style={{ color: '#7f6d57', marginBottom: '12px' }}>
            AUTHENTIC CUSTOMER TESTIMONIALS
          </span>
          <h2 style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: 'clamp(32px, 3.5vw, 50px)' }}>
            Real rituals. <em>Genuine results.</em>
          </h2>
          <p style={{ fontSize: '15px', color: '#686257', marginTop: '8px' }}>
            Unfiltered feedback from customers experiencing Yoginee Bhringa Hair Oil.
          </p>
        </div>

        <div style={{ display: 'flex', gap: '20px', alignItems: 'center', flexWrap: 'wrap' }}>
          <div className="reviews-summary-card">
            <div className="reviews-score-huge">{stats.averageRating.toFixed(1)}</div>
            <div>
              <div className="reviews-stars-row">
                {[1, 2, 3, 4, 5].map((s) => (
                  <Star
                    key={s}
                    size={17}
                    fill={s <= Math.round(stats.averageRating) ? '#c79f47' : 'none'}
                    color="#c79f47"
                  />
                ))}
              </div>
              <div style={{ fontSize: '12px', color: '#6e685d', fontWeight: 500 }}>
                Based on {stats.totalReviews} verified {stats.totalReviews === 1 ? 'review' : 'reviews'}
              </div>
            </div>
          </div>

          <button
            type="button"
            className="primary-button"
            onClick={() => setIsModalOpen(true)}
            style={{ minHeight: '48px', padding: '12px 20px', gap: '10px' }}
          >
            <MessageSquarePlus size={18} /> Write a Review
          </button>
        </div>
      </div>

      {/* ── Reviews submitted in this session awaiting Admin approval ── */}
      {submittedPending.filter((sp) => !reviews.some((r) => r.id === sp.id)).length > 0 && (
        <div style={{ marginBottom: '22px', display: 'grid', gap: '12px' }}>
          {submittedPending
            .filter((sp) => !reviews.some((r) => r.id === sp.id))
            .map((sp) => (
              <div
                key={sp.id}
                style={{
                  background: '#fffbeb',
                  border: '1px solid #f59e0b66',
                  padding: '14px 18px',
                  borderRadius: '6px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  gap: '12px',
                  flexWrap: 'wrap',
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                    <strong>{sp.title}</strong>
                    <span
                      style={{
                        fontSize: '11px',
                        fontWeight: 600,
                        background: '#fef3c7',
                        color: '#92400e',
                        padding: '2px 8px',
                        borderRadius: '999px',
                      }}
                    >
                      Pending Admin Approval
                    </span>
                  </div>
                  <p style={{ fontSize: '13px', color: '#5c534a', marginTop: '4px' }}>
                    &ldquo;{sp.body}&rdquo; &mdash; {sp.displayName} ({sp.rating}/5)
                  </p>
                </div>
              </div>
            ))}
        </div>
      )}

      {/* ── Reviews Cards Grid ── */}
      {isLoading ? (
        <div style={{ padding: '40px', textAlign: 'center', color: '#888' }}>
          Loading verified reviews...
        </div>
      ) : reviews.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '50px 20px', background: 'var(--chalk)', border: '1px solid var(--line)' }}>
          <p style={{ fontSize: '16px', color: '#666' }}>No reviews published yet. Be the first to share your experience!</p>
          <button
            type="button"
            className="primary-button"
            onClick={() => setIsModalOpen(true)}
            style={{ marginTop: '16px' }}
          >
            Write the First Review
          </button>
        </div>
      ) : (
        <div className="reviews-grid">
          {reviews.map((rev) => (
            <article key={rev.id} className="review-item-card">
              <div>
                <div className="review-card-meta">
                  <div className="reviews-stars-row">
                    {[1, 2, 3, 4, 5].map((s) => (
                      <Star
                        key={s}
                        size={15}
                        fill={s <= rev.rating ? '#c79f47' : 'none'}
                        color="#c79f47"
                      />
                    ))}
                  </div>
                  <time style={{ fontSize: '12px', color: '#8c8579' }}>
                    {new Date(rev.createdAt).toLocaleDateString('en-IN', {
                      month: 'short',
                      day: 'numeric',
                      year: 'numeric',
                    })}
                  </time>
                </div>

                <h4>{rev.title}</h4>
                <p>{rev.body}</p>

                {rev.media && rev.media.length > 0 && (
                  <div className="review-media-gallery">
                    {rev.media.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setLightboxMedia(m)}
                        style={{ border: 0, padding: 0, background: 'none' }}
                        aria-label="View photo attachment"
                      >
                        {m.mediaType === 'video' ? (
                          <div
                            className="review-media-thumb"
                            style={{ background: '#242321', display: 'grid', placeItems: 'center', color: 'var(--gold)' }}
                          >
                            ▶
                          </div>
                        ) : (
                          <img
                            src={m.thumbnailPath || m.filePath}
                            alt={m.caption || rev.title}
                            className="review-media-thumb"
                          />
                        )}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div
                style={{
                  borderTop: '1px solid var(--line)',
                  paddingTop: '12px',
                  marginTop: '16px',
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <div className="review-author">
                  <span>{rev.displayName}</span>
                  {rev.isVerifiedBuyer && (
                    <span className="verified-tag">
                      <CheckCircle2 size={11} style={{ display: 'inline', marginRight: '2px' }} /> Verified Buyer
                    </span>
                  )}
                </div>
              </div>
            </article>
          ))}
        </div>
      )}

      {/* ── Review Submission Modal ── */}
      {isModalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="write-review-title"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(36, 35, 33, 0.75)',
            zIndex: 100,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
            backdropFilter: 'blur(3px)',
          }}
        >
          <div
            style={{
              background: 'var(--chalk)',
              maxWidth: '560px',
              width: '100%',
              borderRadius: '4px',
              border: '1px solid var(--line)',
              padding: '32px',
              position: 'relative',
              maxHeight: '90vh',
              overflowY: 'auto',
            }}
          >
            <button
              type="button"
              onClick={() => setIsModalOpen(false)}
              style={{
                position: 'absolute',
                top: '18px',
                right: '18px',
                border: 0,
                background: 'none',
                cursor: 'pointer',
                color: '#666',
              }}
              aria-label="Close dialog"
            >
              <X size={20} />
            </button>

            <span className="eyebrow" style={{ color: '#7f6d57', marginBottom: '8px' }}>
              COMMUNITY FEEDBACK
            </span>
            <h3 id="write-review-title" style={{ fontFamily: 'Cormorant Garamond, serif', fontSize: '28px', marginBottom: '16px' }}>
              Share Your Yoginee Experience
            </h3>

            {formSuccess ? (
              <div style={{ padding: '20px', background: '#e3ebd8', border: '1px solid #c2d6b0', color: '#2d5e21', borderRadius: '4px' }}>
                <CheckCircle2 size={24} style={{ marginBottom: '8px' }} />
                <p style={{ fontSize: '15px', fontWeight: 600 }}>{formSuccess}</p>
              </div>
            ) : (
              <form onSubmit={handleSubmit} style={{ display: 'grid', gap: '16px' }}>
                {formError && (
                  <div style={{ padding: '12px 14px', background: '#fae4e1', border: '1px solid #f3b9b4', color: '#a02319', fontSize: '14px', borderRadius: '4px' }}>
                    {formError}
                  </div>
                )}

                <div>
                  <label style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
                    Rating
                  </label>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    {[1, 2, 3, 4, 5].map((s) => (
                      <button
                        key={s}
                        type="button"
                        onClick={() => setRating(s)}
                        onMouseEnter={() => setHoverRating(s)}
                        onMouseLeave={() => setHoverRating(0)}
                        style={{ border: 0, background: 'none', cursor: 'pointer', padding: '4px' }}
                        aria-label={`Rate ${s} out of 5 stars`}
                      >
                        <Star
                          size={24}
                          fill={(hoverRating || rating) >= s ? '#c79f47' : 'none'}
                          color="#c79f47"
                        />
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="review-name" style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
                    Your Name
                  </label>
                  <input
                    id="review-name"
                    type="text"
                    required
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="e.g. Priya Patil"
                    style={{ width: '100%', padding: '10px 12px', border: '1px solid var(--line)', background: '#fff', fontSize: '15px' }}
                  />
                </div>

                <div>
                  <label htmlFor="review-title" style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
                    Review Headline
                  </label>
                  <input
                    id="review-title"
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g. The comb cap makes scalp application so easy"
                    style={{ width: '100%', padding: '10px 12px', border: '1px solid var(--line)', background: '#fff', fontSize: '15px' }}
                  />
                </div>

                <div>
                  <label htmlFor="review-body" style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
                    Your Review
                  </label>
                  <textarea
                    id="review-body"
                    required
                    rows={4}
                    value={body}
                    onChange={(e) => setBody(e.target.value)}
                    placeholder="Describe how Yoginee Bhringa Hair Oil worked for your scalp ritual..."
                    style={{ width: '100%', padding: '10px 12px', border: '1px solid var(--line)', background: '#fff', fontSize: '15px' }}
                  />
                </div>

                <div>
                  <label htmlFor="review-media" style={{ display: 'block', fontSize: '13px', fontWeight: 600, marginBottom: '6px' }}>
                    Attach Photos or Short Video (Optional, max 3)
                  </label>
                  <input
                    id="review-media"
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp,video/mp4"
                    onChange={handleFileChange}
                    style={{ fontSize: '14px' }}
                  />
                  {files.length > 0 && (
                    <small style={{ color: '#555', display: 'block', marginTop: '4px' }}>
                      Selected: {files.map((f) => f.name).join(', ')}
                    </small>
                  )}
                </div>

                <div style={{ display: 'flex', gap: '12px', justifyContent: 'flex-end', marginTop: '10px' }}>
                  <button
                    type="button"
                    onClick={() => setIsModalOpen(false)}
                    style={{ padding: '10px 18px', border: '1px solid var(--line)', background: 'transparent', cursor: 'pointer' }}
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="primary-button"
                    disabled={submitMutation.isPending}
                    style={{ padding: '10px 24px' }}
                  >
                    {submitMutation.isPending ? 'Submitting...' : 'Submit Review'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* ── Media Lightbox Modal ── */}
      {lightboxMedia && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0, 0, 0, 0.9)',
            zIndex: 110,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '20px',
          }}
          onClick={() => setLightboxMedia(null)}
        >
          <div style={{ position: 'relative', maxWidth: '800px', maxHeight: '80vh' }} onClick={(e) => e.stopPropagation()}>
            <button
              type="button"
              onClick={() => setLightboxMedia(null)}
              style={{
                position: 'absolute',
                top: '-40px',
                right: '0',
                color: '#fff',
                border: 0,
                background: 'none',
                cursor: 'pointer',
              }}
              aria-label="Close photo preview"
            >
              <X size={28} />
            </button>
            {lightboxMedia.mediaType === 'video' ? (
              <video src={lightboxMedia.filePath} controls autoPlay style={{ maxWidth: '100%', maxHeight: '80vh' }} />
            ) : (
              <img
                src={lightboxMedia.filePath}
                alt={lightboxMedia.caption || 'Review photo attachment'}
                style={{ maxWidth: '100%', maxHeight: '80vh', objectFit: 'contain' }}
              />
            )}
          </div>
        </div>
      )}
    </section>
  );
};
