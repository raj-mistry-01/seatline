import 'reflect-metadata';
import { Test } from '@nestjs/testing';
import { expect, test } from 'vitest';
import { AppModule } from '../../src/app.module';

test('Identity can initialize its NestJS module', async () => {
  const module = await Test.createTestingModule({ imports: [AppModule] }).compile();

  try {
    expect(module.get(AppModule)).toBeInstanceOf(AppModule);
  } finally {
    await module.close();
  }
});
