import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { getAdminReviewService, getReviewService } from '../services';
import type { ReviewFilters, ReviewStatus, ReviewSubmitData } from '../services/contracts';

export function useReviews(filters?: ReviewFilters) {
  return useQuery({
    queryKey: ['reviews', filters],
    queryFn: () => getReviewService().getAll(filters),
  });
}

export function useSubmitReview() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (data: ReviewSubmitData) => getReviewService().submit(data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['reviews'] });
      queryClient.invalidateQueries({ queryKey: ['admin-reviews'] });
    },
  });
}

export function useAdminReviews(filters?: ReviewFilters) {
  return useQuery({
    queryKey: ['admin-reviews', filters],
    queryFn: () => getAdminReviewService().getAll(filters),
    refetchOnMount: 'always',
  });
}

export function useUpdateReviewStatus() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, status, adminNotes }: { id: string; status: ReviewStatus; adminNotes?: string }) =>
      getAdminReviewService().updateStatus(id, status, adminNotes),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-reviews'] });
      queryClient.invalidateQueries({ queryKey: ['reviews'] });
    },
  });
}

export function useUpdateReview() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: any }) =>
      getAdminReviewService().update(id, data),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-reviews'] });
      queryClient.invalidateQueries({ queryKey: ['reviews'] });
    },
  });
}

export function useDeleteReview() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => getAdminReviewService().delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['admin-reviews'] });
      queryClient.invalidateQueries({ queryKey: ['reviews'] });
    },
  });
}
