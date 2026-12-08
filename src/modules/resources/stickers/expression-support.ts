export const expressionPermissionHint = 'Проверьте права «Создавать выражения сервера» и «Управлять выражениями сервера».';

export function assetRequired(name: string, field: string): never {
  throw new Error(`Объект «${name}» отсутствует. Для создания требуется поле ${field} с файлом в формате data URI.`);
}
