import { jsonHeaders, requestWithCsrf } from '../identity/csrf.js';
import { protectedAccessStatus, readProtectedData } from '../identity/session.js';

const categoriesUrl = '/api/categories';

export async function loadCategories(categoryId, signal) {
  const path = categoryId ? `${categoriesUrl}/${categoryId}` : categoriesUrl;
  const response = await fetch(path, { headers: jsonHeaders, cache: 'no-store', signal });
  const status = protectedAccessStatus(response);
  if (status) return { status };
  if (response.status === 404 && categoryId) return { status: 'not-found' };
  if (!response.ok) throw new Error('Could not load categories');

  return readProtectedData(response);
}

export async function saveCategory(fields, categoryId, sessionContext) {
  const path = categoryId ? `${categoriesUrl}/${categoryId}` : categoriesUrl;
  const response = await requestWithCsrf(path, categoryId ? 'PATCH' : 'POST', fields, sessionContext);
  const status = protectedAccessStatus(response);
  if (status) return { status };

  switch (response.status) {
    case 200:
    case 201: {
      const { data } = await response.json();
      return { category: data };
    }
    case 404:
      return { message: 'This category is no longer available.' };
    case 422: {
      const { errors } = await response.json();
      return { errors, message: 'Check the highlighted fields and try again.' };
    }
    default:
      throw new Error('Could not save category');
  }
}

export async function deleteCategory(categoryId, sessionContext) {
  const response = await requestWithCsrf(`${categoriesUrl}/${categoryId}`, 'DELETE', { confirmed: true }, sessionContext);
  const status = protectedAccessStatus(response);
  if (status) return { status };

  switch (response.status) {
    case 204:
      return { deleted: true };
    case 404:
      return { message: 'This category is no longer available. Return to the list and refresh it.' };
    case 422: {
      const { errors } = await response.json();
      return { message: errors?.category?.[0] ?? 'Deletion requires confirmation. Cancel and try again.' };
    }
    default:
      throw new Error('Could not delete category');
  }
}
