export interface ApiError extends Error {
  status?: number;
  isRateLimit?: boolean;
  retryDelay?: number;
}

/**
 * Safely fetches a JSON API endpoint and guarantees descriptive Vietnamese
 * errors even when proxies/servers return non-JSON HTML or 413 responses.
 */
export async function safeFetchJson<T = any>(
  url: string,
  options?: RequestInit
): Promise<T> {
  const response = await fetch(url, options);
  const contentType = response.headers.get('content-type') || '';

  let data: any;
  if (contentType.includes('application/json')) {
    try {
      data = await response.json();
    } catch {
      const err: ApiError = new Error('Máy chủ phản hồi dữ liệu JSON không hợp lệ. Vui lòng thử lại.');
      err.status = response.status;
      throw err;
    }
  } else {
    const rawText = await response.text().catch(() => '');
    console.warn(`Non-JSON response from ${url} (${response.status}):`, rawText.slice(0, 200));
    const err: ApiError = new Error(
      response.status === 413
        ? 'Tệp hoặc ảnh chụp có dung lượng quá lớn. Vui lòng chọn ảnh nhẹ hơn hoặc chụp lại.'
        : 'Máy chủ đang tạm bận hoặc phản hồi sai định dạng. Vui lòng thử lại sau giây lát.'
    );
    err.status = response.status;
    throw err;
  }

  if (!response.ok) {
    const err: ApiError = new Error(data?.error || `Yêu cầu thất bại (mã ${response.status}).`);
    err.status = response.status;
    err.isRateLimit = Boolean(data?.isRateLimit || response.status === 429);
    err.retryDelay = typeof data?.retryDelay === 'number' ? data.retryDelay : undefined;
    throw err;
  }

  return data as T;
}
