// Run after the backend build, with BILLING_TEST_DATABASE_URL pointing at a local PostgreSQL database.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { Client } = require('pg');
const { PrismaPg } = require('@prisma/adapter-pg');
const { Test } = require('@nestjs/testing');
const { ValidationPipe } = require('@nestjs/common');
const request = require('supertest');
const { JwtService } = require('@nestjs/jwt');
const { PrismaClient } = require('../dist/generated/prisma/client');
const { PrismaService } = require('../dist/prisma/prisma.service');
const { AppModule } = require('../dist/app.module');

async function run() {
  const url = new URL(process.env.BILLING_TEST_DATABASE_URL);
  assert(['localhost', '127.0.0.1', '[::1]'].includes(url.hostname));
  const schema = 'billing_test_' + randomUUID().replaceAll('-', '');
  const config = {
    connectionString: url.href,
    options: '-c search_path=' + schema,
  };
  const sql = new Client(config);
  const db = new PrismaClient({ adapter: new PrismaPg(config, { schema }) });
  let app;
  await sql.connect();
  await sql.query('CREATE SCHEMA ' + schema);
  try {
    assert.equal(
      (await sql.query('select current_schema() as name')).rows[0].name,
      schema,
    );
    const migrations = path.resolve(__dirname, '../prisma/migrations');
    for (const dir of fs
      .readdirSync(migrations, { withFileTypes: true })
      .filter((d) => d.isDirectory())
      .map((d) => d.name)
      .sort()) {
      await sql.query(
        fs.readFileSync(path.join(migrations, dir, 'migration.sql'), 'utf8'),
      );
    }
    process.env.JWT_SECRET = randomUUID();
    const module = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(PrismaService)
      .useValue(db)
      .compile();
    app = module.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        exceptionFactory:require('../dist/validation-errors').validationException,
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();

    const group = await db.group.create({ data: { name: 'Test' } });
    const student = await db.child.create({
      data: { firstName: 'A', lastName: 'B', groupId: group.id },
    });
    await db.child.create({
      data: {
        firstName: 'C',
        lastName: 'D',
        groupId: group.id,
        status: 'INACTIVE',
      },
    });
    const trainer = await db.trainer.create({
      data: {
        firstName: 'T',
        lastName: 'T',
        specialization: 'Ballet',
        phone: 'test',
      },
    });
    const admin = await db.user.create({
      data: { login: 'studio_admin', role: 'ADMIN', passwordHash: 'disabled' },
    });
    const teacher = await db.user.create({
      data: {
        login: 'test-teacher',
        trainerId: trainer.id,
        passwordHash: 'disabled',
      },
    });
    const jwt = app.get(JwtService);
    const call = (user, method, route) =>
      request(app.getHttpServer())
        [method](route)
        .set('Authorization', 'Bearer ' + jwt.sign({ sub: user.id }));
    const credentials = {login:'second-admin',password:'ExamplePass84'};
    await call(teacher,'post','/users/admins').send(credentials).expect(403);
    // Exercise the scheduled callback across Moscow midnight without waiting for the clock.
    const NativeDate = Date, nativeTimer = global.setTimeout;
    let instant = '2026-06-30T20:59:59Z', tick;
    const runs = [];
    const {BillingService} = require('../dist/billing/billing.service');
    const scheduler = new BillingService(db);
    scheduler.generateMonth = async issue => {runs.push(issue)};
    try {
      global.Date = class extends NativeDate {
        constructor(...args){ super(...(args.length ? args : [instant])) }
        static now(){ return NativeDate.parse(instant) }
      };
      global.setTimeout = cb => {tick=cb;return {unref(){}}};
      await scheduler.onApplicationBootstrap();
      for (const date of ['2026-06-30T21:00:00Z','2026-07-31T21:00:00Z','2026-07-31T22:00:00Z']) {
        instant=date; tick(); await Promise.resolve();
      }
      assert.deepEqual(runs,[true,false,true,false]);
    } finally {global.Date=NativeDate;global.setTimeout=nativeTimer}
    const profileData={login:'atomic-trainer',password:'ExamplePass84',firstName:'Анна',lastName:'Тестовая',phone:'+79991112233',specialization:'Танцы'};
    await call(admin,'post','/users/trainers').send({...profileData,phone:'привет'}).expect(400);
    assert.equal(await db.user.count({where:{login:profileData.login}}),0);
    const atomic=(await call(admin,'post','/users/trainers').send(profileData).expect(201)).body;
    await call(admin,'patch','/users/'+atomic.id+'/promote').expect(200);
    await call(admin,'patch','/users/'+atomic.id+'/demote').expect(200);
    assert.equal((await db.user.findUniqueOrThrow({where:{id:atomic.id}})).trainerId,atomic.trainerId);
    await call(atomic,'get','/users').expect(403);
    const second = (await call(admin,'post','/users/admins').send({...credentials,firstName:'Анна',lastName:'Тестовая',phone:'+79991112233'}).expect(201)).body;
    assert.equal(second.role,'ADMIN');
    assert.equal(second.phone, '+79991112233');
    await call(admin,'patch','/users/'+admin.id+'/disable').expect(400);
    await call(teacher,'patch','/users/'+second.id+'/disable').expect(403);
    await call(admin,'patch','/users/'+second.id+'/disable').expect(200);
    await call(second,'get','/users').expect(401);
    await call(teacher,'patch','/users/'+second.id+'/enable').expect(403);
    await call(admin,'patch','/users/'+second.id+'/enable').expect(200);
    await call(second,'get','/users').expect(200);
    await call(admin,'post','/users/trainers').send({...profileData,login:'123'}).expect(400);
    await call(admin,'post','/users/trainers').send({...profileData,login:'new1',firstName:'Анна1'}).expect(400);
    const note = {occurrence:'1/2026-12-10',text:'Отработать прыжок'};
    await call(teacher,'post','/me/tasks/lesson-note/import').send(note).expect(201);
    await call(teacher,'put','/me/tasks/lesson-note').send({...note,text:'Готово'}).expect(200);
    await call(teacher,'post','/me/tasks/lesson-note/import').send(note).expect(201);
    const notePath='/me/tasks/lesson-note?occurrence='+encodeURIComponent(note.occurrence);
    assert.deepEqual((await call(teacher,'get',notePath).expect(200)).body,{text:'Готово'});
    assert.deepEqual((await call(admin,'get',notePath).expect(200)).body,{text:null});
    const candidate = (await call(admin,'post','/users/trainers').send({...profileData,login:'promote-me'}).expect(201)).body;
    await call(teacher,'patch','/users/'+candidate.id+'/promote').expect(403);
    await call(admin,'patch','/users/'+candidate.id+'/promote').expect(200);
    await call(candidate,'get','/users').expect(200);
    for (const action of ['enable','disable','promote','demote']) {
      await call(second,'patch','/users/'+admin.id+'/'+action).expect(403);
      for (const target of [admin,second]) await call(candidate,'patch','/users/'+target.id+'/'+action).expect(403);
    }
    await call(candidate,'patch','/users/'+second.id).send({trainerId:trainer.id}).expect(403);
    await call(candidate,'post','/users/admins').send({...credentials,login:'blocked-admin',firstName:'Анна',lastName:'Тестовая',phone:'+79991112233'}).expect(403);
    const task = {id:'sample-1',title:'Проверить оплату',due:'',done:false,created:Date.now()};
    await call(teacher,'post','/me/tasks').send(task).expect(201);
    await call(admin,'patch','/me/tasks/sample-1').send({done:true}).expect(404);
    await call(teacher,'patch','/me/tasks/sample-1').send({done:true}).expect(200);
    await call(teacher,'post','/me/tasks').send(task).expect(201);
    assert.deepEqual((await call(admin,'get','/me/tasks').expect(200)).body,[]);
    const mine = (await call(teacher,'get','/me/tasks').expect(200)).body;
    assert.deepEqual(mine,[{...task,accountId:teacher.id,done:true}]);
    const taskPath = '/me/tasks/sample-1';
    const edits = {title:'Написать родителям',due:'2026-12-12'};
    await call(admin,'put',taskPath).send(edits).expect(404);
    await call(admin,'delete',taskPath).expect(404);
    await call(teacher,'put',taskPath).send({...edits,title:' '}).expect(400);
    await call(teacher,'put',taskPath).send(edits).expect(200);
    assert.deepEqual((await call(teacher,'get','/me/tasks')).body,[{...mine[0],...edits}]);
    await call(teacher,'delete',taskPath).expect(204);
    await call(teacher,'post','/me/tasks').send(task).expect(201);
    assert.deepEqual((await call(teacher,'get','/me/tasks')).body,[]);
    await call(teacher,'patch',taskPath).send({done:false}).expect(404);
    const pupil = { groupId: group.id, firstName: 'Ирина', lastName: 'Тестовая', status: 'INACTIVE' };
    const contact = { firstName: 'Ольга', lastName: 'Тестовая', phone: '+79991234567', email: 'parent@example.org' };
    const addChild = body => call(admin, 'post', '/children').send(body);
    for (const invalid of [{heightCm:0},{shoeSize:-1},{phone:'abc'},{birthDate:'1900-12-31'},{birthDate:'9999-12-31'},{birthDate:'2024-02-30'}]) {
      await addChild({...pupil,...invalid,parents:[contact]}).expect(400);
    }
    await addChild({...pupil,parents:[{...contact,phone:'abc'}]}).expect(400);
    await addChild(pupil).expect(400);
    const invalidEmail = await addChild({...pupil, parents: [{...contact, email: 'invalid'}]}).expect(400);
    assert.match(invalidEmail.body.message.join(' '),/Родитель 1.*электронную почту/);
    await addChild({...pupil,lastName:'123',parents:[contact]}).expect(400);
    await addChild({...pupil,parents:[{...contact,middleName:'3'}]}).expect(400);
    await addChild({...pupil, parents: [contact], parentIds: [2147483647]}).expect(404);
    assert.equal(await db.parent.count(), 0);
    await call(teacher, 'post', '/messengers').send({name: 'Telegram'}).expect(403);
    const messenger = (await call(admin, 'post', '/messengers').send({name: ' Telegram '}).expect(201)).body;
    assert.equal(messenger.name, 'Telegram');
    await call(admin, 'post', '/messengers').send({name: 'telegram'}).expect(409);
    assert.deepEqual((await call(admin, 'get', '/messengers').expect(200)).body, [messenger]);
    await addChild({...pupil, parents: [{...contact, messengerId: 2147483647}]}).expect(404);
    const profile = '/trainers/' + trainer.id;
    await call(admin, 'patch', profile).send({birthDate:'2000-02-31'}).expect(400);
    await call(admin, 'patch', profile).send({birthDate:'2000-02-29'}).expect(200);
    assert.equal((await call(admin, 'get', profile).expect(200)).body.birthDate.slice(0,10), '2000-02-29');
    await call(admin, 'patch', profile).send({birthDate:null}).expect(200);
    const firstChild = (await addChild({...pupil, parents: [contact, {...contact, firstName:'Иван', messengerId:messenger.id}]}).expect(201)).body;
    const contacts = (await call(admin,'get','/children/'+firstChild.id+'/parents').expect(200)).body;
    assert.equal(contacts.length, 2);
    assert.deepEqual(contacts.find(p => p.firstName === 'Иван').messengerType, messenger);
    const shared = contacts.find(p => p.firstName === 'Ольга');
    await call(teacher,'patch','/children/parents/'+shared.id).send({email:'teacher@example.org'}).expect(403);
    await call(admin,'patch','/children/parents/'+shared.id).send({email:'new@example.org'}).expect(200);
    assert.equal((await db.parent.findUniqueOrThrow({where:{id:shared.id}})).email,'new@example.org');
    assert.equal(shared.messenger, null);
    await db.parent.update({where:{id:shared.id},data:{phone:'+7 (999) 111-22-33',middleName:'Петровна'}});
    const familySearch = '/children?' + new URLSearchParams({parentName:'петровна тестовая',parentPhone:'11122'});
    assert.deepEqual((await call(admin,'get',familySearch).expect(200)).body.map(p=>p.id),[firstChild.id]);
    await call(admin,'patch','/children/'+firstChild.id).send({phone:'+79000000000'}).expect(200);
    assert.equal((await call(admin,'get','/children/'+firstChild.id)).body.phone,'+79000000000');
    await db.parent.update({where:{id:shared.id},data:{phone:shared.phone,middleName:null}});
    const sibling = (await addChild({...pupil, firstName:'Мария', parentIds:[shared.id]}).expect(201)).body;
    assert.deepEqual((await call(teacher,'get','/children/'+sibling.id+'/parents').expect(200)).body,[{...shared,email:'new@example.org'}]);
    assert.deepEqual((await call(admin,'get','/children/'+student.id+'/parents').expect(200)).body,[]);
    await call(teacher,'get','/children/parents').expect(403);
    const tariff = {
      name: 'Monthly',
      type: 'MONTHLY_GROUP',
      price: 1200.5,
      groupId: group.id,
    };
    await call(teacher, 'post', '/tariffs').send(tariff).expect(403);
    await call(admin,'post','/tariffs').send({...tariff,lessonCount:8}).expect(400);
    const monthly = (
      await call(admin, 'post', '/tariffs').send(tariff).expect(201)
    ).body;
    await call(admin, 'post', '/tariffs').send(tariff).expect(409);
    const issued = (
      await Promise.all(
        [1, 2].map(() =>
          call(admin, 'post', '/subscriptions/generate-month').expect(201),
        ),
      )
    ).map((r) => r.body.created);
    assert.deepEqual(issued, [0, 0]);
    const plans = (await call(admin, 'get', '/subscriptions').expect(200)).body;
    assert.equal(plans.length, 1);
    const plan = plans[0],
      base = '/subscriptions/' + plan.id;
    assert.equal(plan.childId, student.id);
    assert.equal(plan.startDate.slice(8, 10), '01');
    assert.equal(new Date(+new Date(plan.endDate) + 86400000).getUTCDate(), 1);
    await call(admin, 'patch', '/tariffs/' + monthly.id)
      .send({ price: 2000 })
      .expect(200);
    const changed = (
      await call(admin, 'patch', base)
        .send({ discountAmount: 100.5 })
        .expect(200)
    ).body;
    assert.equal(changed.finalPrice, '1100');

    const pay = {
      amount: 300,
      paymentDate: plan.startDate.slice(0, 10),
      method: 'CASH',
      requestId: randomUUID(),
    };
    await call(teacher, 'post', base + '/payments').send(pay).expect(404);
    await call(teacher, 'get', base + '/payments').expect(404);
    await call(teacher, 'patch', base).send({ discountAmount: 10 }).expect(404);
    await call(teacher, 'get', '/subscriptions/debts').expect(403);
    await call(admin, 'post', base + '/payments')
      .send({ ...pay, amount: -1 })
      .expect(400);
    const first = (
      await call(admin, 'post', base + '/payments')
        .send(pay)
        .expect(201)
    ).body;
    const repeated = (
      await call(admin, 'post', base + '/payments')
        .send(pay)
        .expect(201)
    ).body;
    assert.equal(first.id, repeated.id);
    await call(admin, 'post', base + '/payments')
      .send({ ...pay, amount: 301 })
      .expect(409);
    assert.equal(
      (
        await call(
          admin,
          'get',
          '/subscriptions/debts?month=' + pay.paymentDate.slice(0, 7),
        ).expect(200)
      ).body[0].balance,
      '800',
    );
    const finals = await Promise.all(
      [1, 2].map(() =>
        call(admin, 'post', base + '/payments').send({
          ...pay,
          method: 'TRANSFER',
          amount: 800,
          requestId: randomUUID(),
        }),
      ),
    );
    assert.deepEqual(finals.map((r) => r.status).sort(), [201, 409]);
    assert.deepEqual(
      (await call(admin, 'get', '/subscriptions/debts').expect(200)).body,
      [],
    );
    assert.equal(
      (await call(admin, 'get', base + '/payments').expect(200)).body.length,
      2,
    );
    await call(admin, 'patch', base).send({ status: 'CANCELLED' }).expect(409);

    for (const type of ['ONE_TIME', 'INDIVIDUAL']) {
      const t = (
        await call(admin, 'post', '/tariffs')
          .send({ name: type, type, price: 200, durationDays: 3 })
          .expect(201)
      ).body;
      const dto = {
        childId: student.id,
        tariffId: t.id,
        startDate: '2028-02-28',
      };
      const extra = (
        await call(teacher, 'post', '/subscriptions').send(dto).expect(201)
      ).body;
      assert.equal(extra.trainerId, trainer.id);
      assert.equal(extra.endDate.slice(0, 10), '2028-03-01');
      await call(teacher, 'post', '/subscriptions')
        .send({ ...dto, trainerId: trainer.id + 1 })
        .expect(403);
      await call(admin, 'patch', '/tariffs/' + t.id)
        .send({ isActive: false })
        .expect(200);
      await call(teacher, 'post', '/subscriptions').send(dto).expect(400);
    }
    assert.equal(
      (await call(teacher, 'get', '/subscriptions').expect(200)).body.length,
      2,
    );
    await call(teacher, 'get', base).expect(404);
    const secondTrainer = await db.trainer.create({data:{firstName:'Другой', lastName:'Тренер', specialization:'Jazz',phone:'demo'}});
    const secondTeacher = await db.user.create({data:{login:'test-teacher-2',trainerId:secondTrainer.id,passwordHash:'disabled'}});
    const secondChild = await db.child.create({data:{firstName:'Вера',lastName:'Тестовая',groupId:group.id}});
    await call(teacher, 'post', '/rooms').send({name: 'Малый'}).expect(403);
    const small = (await call(admin, 'post', '/rooms').send({name: 'Малый'}).expect(201)).body;
    const large = (await call(admin, 'post', '/rooms').send({name: 'Большой'}).expect(201)).body;
    await call(admin, 'post', '/rooms').send({name: ' Малый '}).expect(409);
    assert.equal((await call(teacher, 'get', '/rooms').expect(200)).body.length, 2);
    for (const type of ['INDIVIDUAL', 'ONE_TIME']) {
      const t = (await call(teacher,'post','/tariffs').send({type,name:'Личный '+type,price:800,lessonCount:2,durationDays:14}).expect(201)).body;
      assert.equal(t.trainerId,trainer.id);
      assert(!(await call(secondTeacher,'get','/tariffs').expect(200)).body.some(row=>row.id === t.id));
      await call(secondTeacher,'patch','/tariffs/'+t.id).send({price:1}).expect(404);
      const startDate = '2029-03-19';
      const planInput={tariffId:t.id,childId:student.id,startDate,discountAmount:25};
      await call(secondTeacher,'post','/subscriptions').send(planInput).expect(403);
      const plan=(await call(teacher,'post','/subscriptions').send(planInput).expect(201)).body;
      const own = '/subscriptions/' + plan.id;
      assert.equal(plan.finalPrice, '775');
      await call(teacher, 'patch', own).send({ discountAmount: 40, status: 'CLOSED' }).expect(200);
      await call(teacher, 'patch', own).send({ status: 'ACTIVE' }).expect(200);
      const receipt = { amount: 100, method: 'TRANSFER', paymentDate: startDate, requestId: randomUUID() };
      const posted = (await call(teacher, 'post', own + '/payments').send(receipt).expect(201)).body;
      assert.equal((await call(teacher, 'post', own + '/payments').send(receipt).expect(201)).body.id, posted.id);
      assert.equal((await call(admin, 'get', own + '/payments').expect(200)).body.length, 1);
      assert.equal((await call(teacher, 'get', own + '/payments').expect(200)).body[0].id, posted.id);
      assert.equal((await call(teacher, 'get', own).expect(200)).body.balance, '660');
      const mine = (await call(teacher, 'get', '/subscriptions').expect(200)).body;
      assert.equal(mine.find(p => p.id === plan.id).paid, '100');
      assert(!mine.some(p => p.tariff.type === 'MONTHLY_GROUP'));
      await call(teacher, 'patch', own).send({ discountAmount: 750 }).expect(409);
      await call(teacher, 'post', own + '/payments').send({...receipt, amount: 661, requestId: randomUUID()}).expect(409);
      await call(secondTeacher, 'get', own + '/payments').expect(404);
      await call(secondTeacher, 'post', own + '/payments').send(receipt).expect(404);
      await call(secondTeacher, 'patch', own).send({ discountAmount: 0 }).expect(404);
      assert.equal((await call(admin, 'get', own).expect(200)).body.balance, '660');
      const ids=[plan.id];
      if(type==='ONE_TIME') ids.push((await call(teacher,'post','/subscriptions').send({...planInput,childId:secondChild.id}).expect(201)).body.id);
      const baseLesson = {type,date:startDate,startTime:'11:00',endTime:'12:00',subscriptionIds:ids};
      await call(teacher,'post','/schedules/extra').send(baseLesson).expect(400);
      const input = {...baseLesson, roomId: small.id};
      await call(secondTeacher,'post','/schedules/extra').send(input).expect(403);
      await call(teacher,'post','/schedules/extra').send({...input, trainerId:secondTrainer.id}).expect(400);
      const l=(await call(teacher,'post','/schedules/extra').send(input).expect(201)).body;
      assert.equal(l.trainerId,trainer.id);
      const ls='/schedules/extra/'+l.id;
      await call(teacher,'patch',ls).send({roomId:null}).expect(400);
      const balance=async id=>(await call(teacher,'get','/subscriptions/'+id).expect(200)).body;
      assert.equal((await balance(plan.id)).remainingLessons,2);
      assert.equal((await balance(plan.id)).availableToBook,1);
      const roster=(await call(teacher,'get','/lessons/'+l.id+'/attendance').expect(200)).body.students;
      assert.deepEqual(roster.map(row=>row.childId).sort(),(type==='ONE_TIME'?[student.id,secondChild.id]:[student.id]).sort());
      await call(teacher,'put','/lessons/'+l.id+'/attendance/'+student.id).send({isPresent:true}).expect(200);
      assert.equal((await balance(plan.id)).remainingLessons,2);
      await call(secondTeacher,'patch',ls).send({status:'COMPLETED'}).expect(403);
      await call(teacher,'patch',ls).send({status:'COMPLETED'}).expect(200);
      await call(teacher,'patch',ls).send({status:'COMPLETED'}).expect(200);
      for(const id of ids) assert.equal((await balance(id)).remainingLessons,1);
      const later={...input,date:'2029-03-20'};
      const booking=(await call(teacher,'post','/schedules/extra').send(later).expect(201)).body;
      await call(teacher,'post','/schedules/extra').send({...input,date:'2029-03-21'}).expect(409);
      await call(teacher,'patch','/schedules/extra/'+booking.id).send({status:'CANCELLED'}).expect(200);
      await call(teacher,'patch',ls).send({status:'PLANNED'}).expect(200);
      for(const id of ids) assert.equal((await balance(id)).remainingLessons,2);
      await call(teacher,'patch',ls).send({status:'CANCELLED'}).expect(200);
    }
    await db.groupTrainer.create({data:{groupId:group.id,trainerId:trainer.id}});
    const baseSlot = {groupId:group.id,trainerId:trainer.id,weekday:'MONDAY',
      startTime:'08:15',endTime:'09:15',startsOn:'2025-03-10'};
    await call(admin,'post','/schedules').send(baseSlot).expect(400);
    await call(admin,'post','/schedules').send({...baseSlot,startTime:'07:59',roomId:small.id}).expect(400);
    await call(admin,'post','/schedules').send({...baseSlot,endTime:'23:01',roomId:small.id}).expect(400);
    const edge = (await call(admin,'post','/schedules').send({...baseSlot,startTime:'08:00',endTime:'23:00',roomId:small.id}).expect(201)).body;
    await call(admin,'delete','/schedules/'+edge.id).expect(204);
    const slot = (await call(admin,'post','/schedules').send({...baseSlot,roomId:small.id}).expect(201)).body;
    const schedule = '/schedules/'+slot.id+'/occurrences/';
    await call(teacher,'get',schedule+'2025-03-03').expect(404);
    assert.equal((await call(teacher,'get','/schedules/week/2025-03-03')).body.length,0);
    assert.equal((await call(teacher,'get',schedule+'2025-03-10')).body.status,'COMPLETED');
    assert.equal((await call(teacher,'get',schedule+'2030-03-11')).body.status,'PLANNED');
    assert.equal(slot.roomId, small.id);
    await call(admin,'patch','/schedules/'+slot.id).send({roomId:null}).expect(400);
    await call(admin, 'patch', '/schedules/'+slot.id).send({roomId: large.id}).expect(200);
    const otherGroup = await db.group.create({data: {name: 'Вторая'}});
    await db.groupTrainer.create({data: {groupId: otherGroup.id, trainerId: secondTrainer.id}});
    const parallel = {groupId: otherGroup.id, trainerId: secondTrainer.id, weekday:'MONDAY',
      startsOn:'2030-03-11', startTime:'08:30', endTime:'09:30'};
    await call(admin, 'post', '/schedules').send({...parallel, roomId:large.id}).expect(409);
    const secondSlot = (await call(admin, 'post', '/schedules').send({...parallel, roomId:small.id}).expect(201)).body;
    const oneDay = schedule+'2030-03-11';
    const otherDay = '/schedules/'+secondSlot.id+'/occurrences/2030-03-11';
    const occupied = await call(teacher, 'patch', oneDay).send({roomId:small.id}).expect(409);
    assert.match(occupied.body.message,/Малый.*08:30.*09:30.*11\.03\.2030/);
    await call(secondTeacher, 'patch', otherDay).send({status:'CANCELLED'}).expect(200);
    await call(teacher, 'patch', oneDay).send({roomId:small.id}).expect(200);
    await call(secondTeacher, 'patch', otherDay).send({status:'PLANNED',roomId:large.id}).expect(200);
    const weekRooms = async date => (await call(teacher, 'get', '/schedules/week/'+date).expect(200)).body;
    assert.equal((await weekRooms('2030-03-11')).find(row=>row.scheduleId===slot.id).roomName, small.name);
    assert.equal((await weekRooms('2030-03-18')).find(row=>row.key===slot.id+'/2030-03-18').roomName, large.name);
    await call(teacher, 'patch', oneDay).send({roomId:null}).expect(400);
    assert.equal((await call(teacher, 'get', oneDay).expect(200)).body.roomId, small.id);
    for (const type of ['ONE_TIME','INDIVIDUAL']) {
      const rate=(await call(teacher,'post','/tariffs').send({name:type,type,price:200,lessonCount:1,durationDays:7}).expect(201)).body;
      const issue = async(childId,startDate)=>(await call(teacher,'post','/subscriptions').send({tariffId:rate.id,childId,startDate}).expect(201)).body.id;
      const start = '2030-04-01', next='2030-04-08';
      const firstPlan=await issue(student.id,start);
      const first=(await call(teacher,'post','/schedules/extra').send({type,date:start,roomId:small.id,repeatUntil:'2031-03-31',
        startTime:type==='ONE_TIME'?'11:00':'14:00',endTime:type==='ONE_TIME'?'12:00':'15:00',subscriptionIds:[firstPlan]}).expect(201)).body;
      const series=await db.lesson.findMany({where:{seriesId:first.seriesId},orderBy:{lessonDate:'asc'}});
      assert.equal(series.length,53);
      assert(series.every(row=>row.roomId === small.id));
      const extraPath = '/schedules/extra/'+series[1].id;
      await call(teacher, 'patch', extraPath).send({roomId:large.id, startTime:'08:45',endTime:'09:05'}).expect(409);
      await call(teacher, 'patch', extraPath).send({roomId:large.id}).expect(200);
      assert.equal((await weekRooms(next)).find(row=>row.key==='lesson-'+series[1].id).roomName, large.name);
      await call(admin, 'post', '/schedules').send({...parallel, roomId:small.id, startsOn:start,
        startTime:type==='ONE_TIME'?'11:10':'14:10',endTime:type==='ONE_TIME'?'11:30':'14:30'}).expect(409);
      assert.equal(series[0].lessonDate.toISOString().slice(0,10),start);
      const id=series[1].id;
      const change='/schedules/extra/'+id;
      if (type==='INDIVIDUAL') {
        const replacement=await issue(secondChild.id,start);
        const firstPath='/schedules/extra/'+first.id;
        await call(secondTeacher,'patch',firstPath).send({subscriptionIds:[replacement]}).expect(403);
        await call(teacher,'patch',firstPath).send({subscriptionIds:[replacement]}).expect(200);
        assert.equal((await db.lesson.findUnique({where:{id:first.id}})).subscriptionId,replacement);
        assert.deepEqual((await call(teacher,'get',firstPath+'/participants').expect(200)).body,[replacement]);
        assert.equal((await call(teacher,'get','/lessons/'+first.id+'/attendance')).body.students[0].childId,secondChild.id);
        assert.equal((await call(teacher,'get','/subscriptions/'+firstPlan)).body.availableToBook,1);
        assert.deepEqual((await call(teacher,'get',change+'/participants').expect(200)).body,[firstPlan]);
        const later='/schedules/extra/'+series[2].id;
        const futureReplacement=await issue(secondChild.id,'2030-04-15');
        await call(teacher,'patch',later).send({subscriptionIds:[firstPlan,futureReplacement]}).expect(400);
        await call(teacher,'patch',later).send({subscriptionIds:[futureReplacement]}).expect(200);
        assert.equal((await call(teacher,'get','/lessons/'+series[2].id+'/attendance')).body.students[0].childId,secondChild.id);
      }
      await call(teacher,'patch',change).send({status:'COMPLETED'}).expect(409);
      const renewed=await issue(student.id,next);
      if(type==='ONE_TIME'){
        const more=await issue(secondChild.id,next);
        await call(secondTeacher,'patch',change).send({subscriptionIds:[more]}).expect(403);
        await call(teacher,'patch',change).send({subscriptionIds:[firstPlan,more]}).expect(200);
        assert.equal((await call(teacher,'get','/lessons/'+id+'/attendance')).body.students.length,2);
        await call(teacher,'patch',change).send({subscriptionIds:[firstPlan]}).expect(200);
        assert.equal((await call(teacher,'get','/lessons/'+id+'/attendance')).body.students.length,1);
      }
      await call(teacher,'patch',change).send({status:'COMPLETED'}).expect(200);
      await call(teacher,'patch',change).send({status:'COMPLETED'}).expect(200);
      assert.equal((await call(teacher,'get','/subscriptions/'+renewed)).body.remainingLessons,0);
      assert.equal((await call(teacher,'get','/subscriptions/'+firstPlan)).body.remainingLessons,1);
    }
    console.log('PASS weekly series, renewal, editable roster, effective dates, automatic group status and fixed monthly tariff.');
    console.log('PASS personal tariffs, teacher isolation, individual/group bookings, roster, reservations, completion, replay and cancellation.');

    console.log(
      'PASS billing HTTP tests: migrations, tariff uniqueness, monthly issue, discounts, extra plans, payments, retries, concurrent collection, balances and permissions.',
    );
  } finally {
    try {
      if (app) await app.close();
      await db.$disconnect();
    } finally {
      await sql.query('ROLLBACK');
      await sql.query('DROP SCHEMA ' + schema + ' CASCADE');
      await sql.end();
    }
  }
}

run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
