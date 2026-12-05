import { jsonHeaders, requestWithCsrf } from '../identity/csrf.js';

const categoriesUrl = '/api/categories';

function accessStatus(response) {
  if (response.status === 401) return 'signed-out';
  if (response.status === 403) return 'unverified';
}

export async function loadCategories(categoryId, signal) {
  const path = categoryId ? `${categoriesUrl}/${categoryId}` : categoriesUrl;
  const response = await fetch(path, { headers: jsonHeaders, cache: 'no-store', signal });
  const status = accessStatus(response);
  if (status) return { status };
  if (response.status === 404 && categoryId) return { status: 'not-found' };
  if (!response.ok) throw new Error('Could not load categories');

  const { data } = await response.json();
  return { status: 'ready', data };
}

export async function saveCategory(fields, categoryId) {
  const path = categoryId ? `${categoriesUrl}/${categoryId}` : categoriesUrl;
  const response = await requestWithCsrf(path, categoryId ? 'PATCH' : 'POST', fields);
  const status = accessStatus(response);
  if (status) return { status };

  switch (response.status) {
    case 200:
    case 201: {
      const { data } = await response.json();
      return { category: data };
    }
    case 404:
      return { message: 'This category is no longer available.' };
    case 419:
      return { message: 'Your session expired. Sign in again and retry.' };
    case 422: {
      const { errors } = await response.json();
      return { errors, message: 'Check the highlighted fields and try again.' };
    }
    default:
      throw new Error('Could not save category');
  }
}

export async function deleteCategory(categoryId) {
  const response = await requestWithCsrf(`${categoriesUrl}/${categoryId}`, 'DELETE', { confirmed: true });
  const status = accessStatus(response);
  if (status) return { status };

  switch (response.status) {
    case 204:
      return { deleted: true };
    case 404:
      return { message: 'This category is no longer available. Return to the list and refresh it.' };
    case 419:
      return { message: 'Your session expired. Sign in again and retry.' };
    case 422:
      return { message: 'Deletion requires confirmation. Cancel and try again.' };
    default:
      throw new Error('Could not delete category');
  }
}
