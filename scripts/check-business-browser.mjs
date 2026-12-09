import assert from 'node:assert/strict';
import { chromium, devices } from 'playwright';
import { courses } from '../src/business/courses.js';
import { topics } from '../src/business/topics.js';
import { sessions } from '../src/classroom/catalog.js';

const base = process.argv.includes('--live') ? 'https://www.amachina-yuexin.com' : 'http://127.0.0.1:4183';

const groupNames = ['企业服务','课程体系','案例与观点','关于我们'];

async function checkHeaderScroll(page) {
  const header = page.getByRole('banner');
  const nav = header.getByRole('navigation', {name:'主导航'});
  const footer = page.getByRole('navigation', {name:'页脚导航'});
  const mobile = page.viewportSize().width < 768;
  const groups = nav.locator(mobile ? '.mobile-groups' : '.desktop-groups');
  const toggle = nav.locator('.mobile-menu > summary');
  const expected = await footer.locator(':scope > div').evaluateAll(sections => sections.map(section => ({
    title: section.querySelector('h2').textContent,
    links: [...section.querySelectorAll('a')].map(a => ({name:a.textContent, url:a.href})),
  })));
  assert.deepEqual(expected.map(group => group.title),groupNames);
  assert.ok(expected.find(group => group.title === '关于我们').links.some(link => link.name === '客户与口碑'));
  assert.deepEqual(expected.find(group => group.title === '课程体系').links.map(link => link.name),
    ['悦心教室','课程咨询目录','组织能力地图']);

  for (const group of expected) {
    const section = groups.locator('.menu-group').filter({has:page.locator('summary', {hasText:group.title})});
    for (const item of group.links) {
      await page.evaluate(() => window.scrollTo({top:1100,behavior:'instant'}));
      assert.ok(await page.evaluate(() => scrollY > 300));
      if (mobile) await toggle.click();
      await section.locator('summary').click();
      assert.deepEqual(await section.getByRole('link').allTextContents(),group.links.map(link => link.name));
      const panel=await section.locator('ul').boundingBox();
      assert.ok(panel && panel.x>=0 && panel.x+panel.width<=page.viewportSize().width+1);
      const destination = section.getByRole('link', {name:item.name,exact:true});
      assert.equal(await destination.evaluate(a => a.href),item.url);
      await destination.click();
      await page.waitForURL(item.url);
      await page.waitForFunction(() => !document.querySelector('header details[open]'));
      const hash = new URL(item.url).hash;
      if (hash) {
        await page.waitForFunction(hash => {
          const top=document.querySelector(hash+' h2').getBoundingClientRect().top;
          return scrollY > 0 && top >= document.querySelector('header').getBoundingClientRect().bottom && top < innerHeight/2;
        },hash);
      } else {
        await page.waitForFunction(() => {
          const title=document.querySelector('h1')?.getBoundingClientRect();
          return scrollY === 0 && title && title.top >= 0 && title.top < innerHeight;
        });
      }
    }
  }
  await page.evaluate(() => window.scrollTo({top:1100,behavior:'instant'}));
  await header.getByRole('link', {name:'悦心领导力中心'}).click();
  await page.waitForFunction(() => location.pathname.endsWith('/') && !location.hash && scrollY === 0);

  if (mobile) await toggle.click();
  const trigger = groups.locator('summary').filter({hasText:'关于我们'});
  await trigger.focus();
  await page.keyboard.press('Enter');
  await page.keyboard.press('Tab');
  assert.equal(await page.evaluate(() => document.activeElement.textContent), '中心介绍');
  await page.keyboard.press('Escape');
  assert.ok(await trigger.evaluate(el => document.activeElement === el && !el.parentElement.open));
  if (mobile) {
    await page.keyboard.press('Escape');
    assert.ok(await toggle.evaluate(el => document.activeElement === el && !el.parentElement.open));
    await toggle.click();
  }
  await trigger.click();
  await groups.locator('summary').filter({hasText:'课程体系'}).click();
  assert.equal(await groups.locator('details[open]').count(),1);
  await page.mouse.click(2,150);
  assert.equal(await header.locator('details[open]').count(),0);
}

const browser = await chromium.launch();
try {
  const layout = await browser.newPage();
  await layout.goto(base+'/');
  for (const width of [320,390,767,768,820,1024,1440]) {
    await layout.setViewportSize({width,height:800});
    const header = layout.getByRole('banner');
    const nav = header.getByRole('navigation',{name:'主导航'});
    assert.equal(await nav.getByRole('link').count(),0);
    const visibleTriggers = nav.locator('summary:visible');
    assert.deepEqual(await visibleTriggers.allTextContents(), width < 768 ? ['菜单'] : groupNames);
    const controls = header.locator('a:visible, summary:visible');
    let previousRight=0;
    for (const control of await controls.all()) {
      const box=await control.boundingBox();
      assert.ok(box && box.width>0 && box.x>=previousRight-1 && box.x+box.width<=width+1, 'Header controls must fit at '+width);
      previousRight=box.x+box.width;
    }
  }
  await layout.setViewportSize({width:320,height:568});
  await layout.goto(base+'/classroom/');
  const choices = layout.getByRole('navigation',{name:'悦心教室选课方式'});
  const directoryBox=await choices.getByRole('link',{name:'查看课程咨询目录'}).boundingBox();
  assert.ok(directoryBox && directoryBox.x >= 0 && directoryBox.x + directoryBox.width <= 320 && directoryBox.y + directoryBox.height < 568);
  await layout.close();
  for (const [device, options] of [['desktop',{viewport:{width:1440,height:900}}],['mobile',devices['iPhone 13']]]) {
    const context = await browser.newContext(options);
    const page = await context.newPage();
    await page.goto(base+'/');
    await checkHeaderScroll(page);
    const footerNav=page.getByRole('navigation',{name:'页脚导航'});
    await page.locator('footer').scrollIntoViewIfNeeded();
    await footerNav.getByRole('link',{name:'悦心教室',exact:true}).click();
    const classroomNav=page.getByRole('navigation',{name:'悦心教室选课方式'});
    await classroomNav.waitFor();
    await page.waitForFunction(()=>window.scrollY===0);
    const contactLink=page.locator('footer').getByRole('link',{name:'联系我们',exact:true});
    for (let n=0;n<2;n++) {
      await contactLink.scrollIntoViewIfNeeded();
      assert.ok(await page.evaluate(()=>scrollY>500));
      await contactLink.click();
      await page.getByRole('heading',{name:'联系我们',exact:true}).waitFor();
      await page.waitForFunction(()=>window.scrollY===0);
      assert.ok(await page.locator('h1').evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight));
    }
    await page.goto(base+'/classroom/');
    await page.getByRole('link',{name:'查看课程咨询目录',exact:true}).click();
    const search=page.getByRole('searchbox',{name:'查找课程'});
    for(const course of courses.filter(course=>course.alias)) {
      await search.fill(course.alias);
      const result=page.locator('.course-index a');
      await result.filter({hasText:course.title}).waitFor();
      assert.equal(await result.count(),1);
    }
    await page.locator('.course-index a').click();
    await page.getByRole('link',{name:'咨询此班次'}).click();
    const selected = sessions.find(s=>s.courseId==='31');
    assert.equal(new URL(page.url()).searchParams.get('session'),selected.id);
    await page.getByRole('form',{name:selected.title+'班次咨询'}).waitFor();
    await page.goto(base+'/courses/130/');
    await page.getByRole('link',{name:'管理者与组织领导力'}).click();
    assert.equal(new URL(page.url()).hash,'#area-3');
    await page.locator('#area-3').getByRole('link',{name:courses[0].title,exact:true}).waitFor();
    await page.goto(base+'/courses/');
    await search.fill('创造杰出绩效的教导');
    await page.locator('.course-index').getByRole('link',{name:/创造杰出绩效的教导/}).click();
    await page.getByRole('heading',{name:'创造杰出绩效的教导',exact:true}).waitFor();
    await page.getByRole('link',{name:'咨询此班次'}).click();
    const coachingSession=sessions.find(s=>s.courseId==='6');
    await page.getByRole('form',{name:coachingSession.title+'班次咨询'}).waitFor();
    assert.equal(new URL(page.url()).searchParams.get('session'),coachingSession.id);
    await page.waitForFunction(()=>{
      const top=document.querySelector('a[aria-expanded="true"]').closest('li').getBoundingClientRect().top;
      return scrollY>300 && Math.abs(top-80)<5;
    });
    await page.getByRole('link',{name:'收起咨询：'+coachingSession.title}).click();
    await page.waitForURL(url=>!url.searchParams.has('session'));
    assert.ok(await page.evaluate(()=>scrollY>300));
    await footerNav.getByRole('link',{name:'悦心教室',exact:true}).click();
    await page.waitForFunction(()=>scrollY===0);
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    for(const topic of topics) {
      await page.goto(base+'/solutions/#'+topic.id);
      await page.getByRole('link',{name:'咨询'+topic.name,exact:true}).click();
      const textarea=page.locator('textarea[name=message]');
      await page.waitForFunction(name=>document.querySelector('textarea[name=message]')?.value.includes(name),topic.name);
      assert.equal(await textarea.inputValue(),'我想咨询'+topic.name+'。');
      await page.waitForFunction(()=>window.scrollY===0);
    }
    await page.goto(base+'/cases/2/');
    await page.getByRole('link',{name:'销售与渠道管理',exact:true}).click();
    assert.equal(new URL(page.url()).hash,'#sales');
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
    await context.close();
    console.log(device+' passed: course and case navigation, course search, session and contact inquiries');
  }
} finally { await browser.close(); }
